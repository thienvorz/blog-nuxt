import { nextTick, reactive, toValue, watch, type MaybeRefOrGetter, type WatchStopHandle } from 'vue'

import type { LikeResponse } from '~/types'
import { createLatestRequest } from '~/utils/latest-request'

// The hearts: the current user's liked state and the like counts, shared by
// every heart on the page (a card and the detail page show the same article).
// Plain Vue (explicit imports), so it is unit tested without Nuxt;
// stores/likes.ts creates one per app with $api.
//
// - Counts start from the article's likes_count (server-rendered). After a
//   like/unlike, the count from the API response wins, until the article is
//   fetched again with a different likes_count (then the fresh value wins).
// - Liked state comes only from GET /me/likes (loadLiked), never from the
//   article's liked_by_me: the server renders as a guest, so every heart is
//   "not liked" in the HTML and during hydration.
// - toggle() is optimistic: the heart and the count change at once, and roll
//   back if the request fails. Clicks on a heart whose request is still in
//   flight are ignored.

// The article fields a heart needs.
export interface LikeTarget {
  id: number
  likes_count: number
}

export interface LikeView {
  liked: boolean
  count: number
  pending: boolean
}

export interface ArticleLikesOptions {
  // POST (liked = true) or DELETE /articles/:id/like.
  setLike: (id: number, liked: boolean) => Promise<LikeResponse>
  // GET /me/likes?article_ids=...: the liked ids among `ids`.
  fetchLiked: (ids: number[], signal: AbortSignal) => Promise<number[]>
  // A like/unlike failed (after the rollback).
  onError?: (error: unknown) => void
}

// GET /me/likes accepts at most 100 distinct ids (per_page is at most 100 too).
export const MAX_LIKED_IDS = 100

interface CountOverride {
  // The article's likes_count this override was made on top of.
  base: number
  count: number
}

export function createArticleLikes({ setLike, fetchLiked, onError }: ArticleLikesOptions) {
  const liked = reactive(new Map<number, boolean>())
  const counts = reactive(new Map<number, CountOverride>())
  const pending = reactive(new Set<number>())

  // Whose liked state `liked` holds, and which ids were last loaded (or are
  // loading) for that user.
  let userId: number | null = null
  let loadedKey: string | null = null
  const latest = createLatestRequest()
  // A heart changed after a load started keeps its own state when that load
  // finishes (the load may predate the click).
  let clock = 0
  const changedAt = new Map<number, number>()

  function view(article: LikeTarget): LikeView {
    const override = counts.get(article.id)
    return {
      liked: liked.get(article.id) ?? false,
      count: override && override.base === article.likes_count ? override.count : article.likes_count,
      pending: pending.has(article.id),
    }
  }

  async function toggle(article: LikeTarget): Promise<void> {
    const { id } = article
    if (pending.has(id)) return

    const before = view(article)
    const previousLiked = liked.get(id)
    const previousCount = counts.get(id)
    const base = article.likes_count
    const want = !before.liked

    pending.add(id)
    changedAt.set(id, ++clock)
    liked.set(id, want)
    counts.set(id, { base, count: Math.max(0, before.count + (want ? 1 : -1)) })
    try {
      const response = await setLike(id, want)
      liked.set(id, response.liked)
      counts.set(id, { base, count: response.likes_count })
    } catch (error) {
      if (previousLiked === undefined) liked.delete(id)
      else liked.set(id, previousLiked)
      if (previousCount === undefined) counts.delete(id)
      else counts.set(id, previousCount)
      onError?.(error)
    } finally {
      pending.delete(id)
    }
  }

  // Forget the liked state (logout, or another user). Counts stay: they are
  // the same for everybody.
  function setUser(id: number | null) {
    if (id === userId) return
    userId = id
    loadedKey = null
    latest.cancel()
    liked.clear()
    changedAt.clear()
  }

  // The liked state of these articles for this user: one GET /me/likes for
  // the whole page. Asking again for the same user and ids does nothing (also
  // while that request is in flight); a new request drops the one in flight.
  async function loadLiked(user: number | null, ids: readonly number[]): Promise<void> {
    setUser(user)
    if (user === null) return
    const unique = [...new Set(ids)].slice(0, MAX_LIKED_IDS)
    const key = `${user}:${unique.join(',')}`
    if (key === loadedKey) return
    loadedKey = key
    if (unique.length === 0) {
      latest.cancel()
      return
    }

    const startedAt = clock
    const result = await latest.run((signal) => fetchLiked(unique, signal))
    if (result.status === 'stale') return
    if (result.status === 'error') {
      // Hearts stay as they are; the next reload of the page tries again.
      if (loadedKey === key) loadedKey = null
      return
    }
    const likedIds = new Set(result.value)
    for (const id of unique) {
      if ((changedAt.get(id) ?? 0) > startedAt) continue
      liked.set(id, likedIds.has(id))
    }
  }

  return { view, toggle, loadLiked, setUser }
}

export type ArticleLikes = ReturnType<typeof createArticleLikes>

// Keeps the liked state of a page's articles loaded: once the user is known,
// and again after pagination, a new search, or login/logout.
//
// `ids` must be null while the page's articles are loading. The load waits a
// tick, so a page that refetches its list on login (and goes back to null)
// sends one request for the new list instead of one for the old list too.
export function watchLikedState(
  likes: Pick<ArticleLikes, 'loadLiked' | 'setUser'>,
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
    if (user === null) likes.setUser(null)
    else if (current) await likes.loadLiked(user, current)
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
