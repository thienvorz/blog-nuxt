import { nextTick, reactive, toValue, watch, type MaybeRefOrGetter, type WatchStopHandle } from 'vue'

import type { ArticleStatesResponse, BookmarkResponse, LikeResponse } from '~/types'
import { createLatestRequest } from '~/utils/latest-request'

// The current user's state of each article: the hearts (liked + like counts)
// and the bookmark icons, shared by every icon on the page (a card and the
// detail page show the same article). Plain Vue (explicit imports), so it is
// unit tested without Nuxt; stores/article-states.ts creates one per app with
// $api.
//
// - Liked and bookmarked state come from GET /me/article_states (loadStates:
//   ONE request per page for both), never from the liked_by_me of an article
//   the server rendered: the server renders as a guest, so every heart and
//   bookmark is "off" in the HTML and during hydration. The one exception is
//   seed(): a list the client fetched as the user (the Saved articles page)
//   already carries the state, so it needs no extra request.
// - Counts (likes only; bookmarks are private and have none) start from the
//   article's likes_count (server-rendered). After a like/unlike, the count
//   from the API response wins, until the article is fetched again with a
//   different likes_count (then the fresh value wins).
// - toggleLike() / toggleBookmark() are optimistic: the icon (and the count)
//   change at once, and roll back if the request fails. Clicks on an icon
//   whose request is still in flight are ignored. Each flag has its own
//   pending state: a heart in flight doesn't block that article's bookmark.

// The article fields a heart needs.
export interface LikeTarget {
  id: number
  likes_count: number
}

// The article fields a bookmark icon needs.
export interface BookmarkTarget {
  id: number
}

export interface LikeView {
  liked: boolean
  count: number
  pending: boolean
}

export interface BookmarkView {
  bookmarked: boolean
  pending: boolean
}

// One article's state as a list fetched by this user already carries it
// (GET /me/bookmarks: liked_by_me is the user's, and every item is saved).
export interface SeedItem {
  id: number
  liked: boolean
  bookmarked: boolean
}

export interface ArticleStatesOptions {
  // POST (liked = true) or DELETE /articles/:id/like.
  setLike: (id: number, liked: boolean) => Promise<LikeResponse>
  // POST (bookmarked = true) or DELETE /articles/:id/bookmark.
  setBookmark: (id: number, bookmarked: boolean) => Promise<BookmarkResponse>
  // GET /me/article_states?article_ids=...: the liked and bookmarked ids among `ids`.
  fetchStates: (ids: number[], signal: AbortSignal) => Promise<ArticleStatesResponse>
  // A like/unlike or bookmark/unbookmark failed (after the rollback).
  // `wanted` is the state the click asked for.
  onLikeError?: (error: unknown, wanted: boolean) => void
  onBookmarkError?: (error: unknown, wanted: boolean) => void
}

// GET /me/article_states accepts at most 100 distinct ids (per_page is at most 100 too).
export const MAX_STATE_IDS = 100

interface CountOverride {
  // The article's likes_count this override was made on top of.
  base: number
  count: number
}

// One on/off state per article (liked, bookmarked).
interface Flag {
  values: Map<number, boolean>
  pending: Set<number>
  // When each article's flag was last clicked (the shared clock below). A flag
  // changed after a load started keeps its own state when that load finishes
  // (the load may predate the click).
  changedAt: Map<number, number>
}

function createFlag(): Flag {
  return { values: reactive(new Map()), pending: reactive(new Set()), changedAt: new Map() }
}

interface ToggleHooks<R> {
  // The state the API answered.
  confirmed: (response: R) => boolean
  // Optimistic extras (the like count), applied, kept and rolled back with the flag.
  onStart?: (want: boolean) => void
  onSuccess?: (response: R) => void
  onFailure?: () => void
  onError?: (error: unknown, wanted: boolean) => void
}

export function createArticleStates({ setLike, setBookmark, fetchStates, onLikeError, onBookmarkError }: ArticleStatesOptions) {
  const liked = createFlag()
  const bookmarked = createFlag()
  const counts = reactive(new Map<number, CountOverride>())
  // bookmarked_at from the last bookmark response (null after removing).
  const savedAt = reactive(new Map<number, string | null>())

  // Whose state the flags hold, and which ids were last loaded (or are
  // loading) for that user.
  let userId: number | null = null
  let loadedKey: string | null = null
  const latest = createLatestRequest()
  let clock = 0

  // Optimistic toggle of one flag: set it at once, keep what the API answers,
  // restore the previous value if the request fails. Ignored while this
  // flag's request for the article is in flight.
  async function toggleFlag<R>(flag: Flag, id: number, send: (want: boolean) => Promise<R>, hooks: ToggleHooks<R>) {
    if (flag.pending.has(id)) return
    const previous = flag.values.get(id)
    const want = !(previous ?? false)

    flag.pending.add(id)
    flag.changedAt.set(id, ++clock)
    flag.values.set(id, want)
    hooks.onStart?.(want)
    try {
      const response = await send(want)
      flag.values.set(id, hooks.confirmed(response))
      hooks.onSuccess?.(response)
    } catch (error) {
      if (previous === undefined) flag.values.delete(id)
      else flag.values.set(id, previous)
      hooks.onFailure?.()
      hooks.onError?.(error, want)
    } finally {
      flag.pending.delete(id)
    }
  }

  function likeView(article: LikeTarget): LikeView {
    const override = counts.get(article.id)
    return {
      liked: liked.values.get(article.id) ?? false,
      count: override && override.base === article.likes_count ? override.count : article.likes_count,
      pending: liked.pending.has(article.id),
    }
  }

  function bookmarkView(article: BookmarkTarget): BookmarkView {
    return {
      bookmarked: bookmarked.values.get(article.id) ?? false,
      pending: bookmarked.pending.has(article.id),
    }
  }

  function toggleLike(article: LikeTarget): Promise<void> {
    const { id } = article
    const base = article.likes_count
    const before = likeView(article).count
    const previousCount = counts.get(id)
    return toggleFlag(liked, id, (want) => setLike(id, want), {
      confirmed: (response) => response.liked,
      onStart: (want) => counts.set(id, { base, count: Math.max(0, before + (want ? 1 : -1)) }),
      onSuccess: (response) => counts.set(id, { base, count: response.likes_count }),
      onFailure: () => {
        if (previousCount === undefined) counts.delete(id)
        else counts.set(id, previousCount)
      },
      onError: onLikeError,
    })
  }

  function toggleBookmark(article: BookmarkTarget): Promise<void> {
    const { id } = article
    return toggleFlag(bookmarked, id, (want) => setBookmark(id, want), {
      confirmed: (response) => response.bookmarked,
      onSuccess: (response) => savedAt.set(id, response.bookmarked_at),
      onError: onBookmarkError,
    })
  }

  // When this user saved the article, as the last bookmark response said
  // (re-saving after removing is a new bookmark, saved now). undefined if no
  // response came yet: use the list's bookmarked_at.
  function bookmarkedAt(id: number): string | null | undefined {
    return savedAt.get(id)
  }

  // Forget the user's state (logout, or another user). Counts stay: they are
  // the same for everybody.
  function setUser(id: number | null) {
    if (id === userId) return
    userId = id
    loadedKey = null
    latest.cancel()
    for (const flag of [liked, bookmarked]) {
      flag.values.clear()
      flag.changedAt.clear()
    }
    savedAt.clear()
  }

  // Take before requesting a list for seed(): icons clicked after it keep
  // their own state when the list arrives.
  function stamp(): number {
    return clock
  }

  // Fill the icons from a list fetched as `user` (no request), with the same
  // rules as a load: icons clicked since `since` (stamp()) keep their state.
  // The ids count as loaded, so the page's useArticleStates sends nothing for
  // them.
  function seed(user: number, since: number, items: readonly SeedItem[]) {
    setUser(user)
    for (const item of items) {
      if ((liked.changedAt.get(item.id) ?? 0) <= since) liked.values.set(item.id, item.liked)
      if ((bookmarked.changedAt.get(item.id) ?? 0) <= since) bookmarked.values.set(item.id, item.bookmarked)
    }
    const unique = [...new Set(items.map((item) => item.id))].slice(0, MAX_STATE_IDS)
    // A load in flight was for other ids (an older page): drop it.
    latest.cancel()
    loadedKey = `${user}:${unique.join(',')}`
  }

  // The liked and bookmarked state of these articles for this user: one GET
  // /me/article_states for the whole page. Asking again for the same user and
  // ids does nothing (also while that request is in flight); a new request
  // drops the one in flight.
  async function loadStates(user: number | null, ids: readonly number[]): Promise<void> {
    setUser(user)
    if (user === null) return
    const unique = [...new Set(ids)].slice(0, MAX_STATE_IDS)
    const key = `${user}:${unique.join(',')}`
    if (key === loadedKey) return
    loadedKey = key
    if (unique.length === 0) {
      latest.cancel()
      return
    }

    const startedAt = clock
    const result = await latest.run((signal) => fetchStates(unique, signal))
    if (result.status === 'stale') return
    if (result.status === 'error') {
      // Icons stay as they are; the next reload of the page tries again.
      if (loadedKey === key) loadedKey = null
      return
    }
    const answers: [Flag, Set<number>][] = [
      [liked, new Set(result.value.liked_article_ids)],
      [bookmarked, new Set(result.value.bookmarked_article_ids)],
    ]
    for (const [flag, onIds] of answers) {
      for (const id of unique) {
        if ((flag.changedAt.get(id) ?? 0) > startedAt) continue
        flag.values.set(id, onIds.has(id))
      }
    }
  }

  return { likeView, bookmarkView, bookmarkedAt, toggleLike, toggleBookmark, loadStates, setUser, stamp, seed }
}

export type ArticleStates = ReturnType<typeof createArticleStates>

// Keeps the state of a page's articles loaded: once the user is known, and
// again after pagination, a new search, or login/logout.
//
// `ids` must be null while the page's articles are loading. The load waits a
// tick, so a page that refetches its list on login (and goes back to null)
// sends one request for the new list instead of one for the old list too.
export function watchArticleStates(
  states: Pick<ArticleStates, 'loadStates' | 'setUser'>,
  userId: MaybeRefOrGetter<number | null>,
  ids: MaybeRefOrGetter<readonly number[] | null>,
): WatchStopHandle {
  let scheduled = false

  async function sync() {
    if (scheduled) return
    scheduled = true
    await nextTick()
    scheduled = false
    const user = toValue(userId)
    const current = toValue(ids)
    if (user === null) states.setUser(null)
    else if (current) await states.loadStates(user, current)
  }

  return watch(
    () => {
      const current = toValue(ids)
      return `${toValue(userId) ?? '-'}|${current ? current.join(',') : 'loading'}`
    },
    sync,
    { immediate: true },
  )
}
