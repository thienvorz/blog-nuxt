import { message } from 'ant-design-vue'

import type { ArticleStatesResponse, BookmarkResponse, LikeResponse } from '~/types'

// The hearts and bookmark icons of the whole app (utils/article-states.ts)
// with $api.
//
// The liked and bookmarked state live in closure variables, not in store
// state, so they are never serialized into the SSR payload: the server is
// always a guest and renders every icon as "off". Only the client loads them
// (useArticleStates), once auth is known.
export const useArticleStatesStore = defineStore('article-states', () => {
  const { $api } = useNuxtApp()

  // 401: $api already sent the user to /login. 404: the article is gone or
  // no longer visible to this user.
  function reportError(error: unknown, failed: string) {
    const apiError = toApiError(error)
    if (apiError.status === 401) return
    message.error(apiError.status === 404 ? 'This article is no longer available.' : `${failed}: ${apiError.message}`)
  }

  const states = createArticleStates({
    setLike: (id, liked) => $api<LikeResponse>(`/articles/${id}/like`, { method: liked ? 'POST' : 'DELETE' }),
    setBookmark: (id, bookmarked) =>
      $api<BookmarkResponse>(`/articles/${id}/bookmark`, { method: bookmarked ? 'POST' : 'DELETE' }),
    fetchStates: (ids, signal) =>
      $api<ArticleStatesResponse>('/me/article_states', { query: { article_ids: ids.join(',') }, signal }),
    onLikeError: (error) => reportError(error, 'Your like could not be saved'),
    onBookmarkError: (error, wanted) =>
      reportError(error, wanted ? 'The article could not be saved' : 'The article could not be removed from your saved articles'),
  })

  return {
    likeView: states.likeView,
    bookmarkView: states.bookmarkView,
    bookmarkedAt: states.bookmarkedAt,
    toggleLike: states.toggleLike,
    toggleBookmark: states.toggleBookmark,
    loadStates: states.loadStates,
    setUser: states.setUser,
    stamp: states.stamp,
    seed: states.seed,
  }
})
