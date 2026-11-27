import { message } from 'ant-design-vue'

import type { LikeResponse, LikedArticlesResponse } from '~/types'

// The hearts of the whole app (utils/article-likes.ts) with $api.
//
// The liked state lives in closure variables, not in store state, so it is
// never serialized into the SSR payload: the server is always a guest and
// renders every heart as "not liked". Only the client loads it
// (useLikedState), once auth is known.
export const useLikesStore = defineStore('likes', () => {
  const { $api } = useNuxtApp()

  const likes = createArticleLikes({
    setLike: (id, liked) => $api<LikeResponse>(`/articles/${id}/like`, { method: liked ? 'POST' : 'DELETE' }),
    fetchLiked: async (ids, signal) => {
      const response = await $api<LikedArticlesResponse>('/me/likes', {
        query: { article_ids: ids.join(',') },
        signal,
      })
      return response.liked_article_ids
    },
    onError: (error) => {
      const apiError = toApiError(error)
      // 401: $api already sent the user to /login.
      if (apiError.status === 401) return
      message.error(
        apiError.status === 404
          ? 'This article is no longer available.'
          : `Your like could not be saved: ${apiError.message}`,
      )
    },
  })

  return { view: likes.view, toggle: likes.toggle, loadLiked: likes.loadLiked, setUser: likes.setUser }
})
