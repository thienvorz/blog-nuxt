import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'

import type { ArticleStatesResponse, BookmarkResponse, LikeResponse } from '../../app/types'
import { createArticleStates, watchArticleStates, type ArticleStatesOptions } from '../../app/utils/article-states'

// A promise the test resolves or rejects by hand.
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

// Lets pending promise callbacks and Vue's scheduler run.
async function settle() {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve()
    await nextTick()
  }
}

function answer(liked: number[], bookmarked: number[] = []): ArticleStatesResponse {
  return { liked_article_ids: liked, bookmarked_article_ids: bookmarked }
}

function setup(overrides: Partial<ArticleStatesOptions> = {}) {
  const likeCalls: { id: number; liked: boolean; result: ReturnType<typeof deferred<LikeResponse>> }[] = []
  const setLike = vi.fn((id: number, liked: boolean) => {
    const result = deferred<LikeResponse>()
    likeCalls.push({ id, liked, result })
    return result.promise
  })
  const bookmarkCalls: { id: number; bookmarked: boolean; result: ReturnType<typeof deferred<BookmarkResponse>> }[] = []
  const setBookmark = vi.fn((id: number, bookmarked: boolean) => {
    const result = deferred<BookmarkResponse>()
    bookmarkCalls.push({ id, bookmarked, result })
    return result.promise
  })
  // Liked: the even ids. Bookmarked: multiples of 3.
  const fetchStates = vi.fn(async (ids: number[]) =>
    answer(
      ids.filter((id) => id % 2 === 0),
      ids.filter((id) => id % 3 === 0),
    ),
  )
  const onLikeError = vi.fn()
  const onBookmarkError = vi.fn()
  const states = createArticleStates({ setLike, setBookmark, fetchStates, onLikeError, onBookmarkError, ...overrides })
  return { states, likeCalls, setLike, bookmarkCalls, setBookmark, fetchStates, onLikeError, onBookmarkError }
}

const article = { id: 8, likes_count: 3 }
const SAVED_AT = '2026-11-28T09:15:02.481Z'

describe('toggleLike', () => {
  it('updates the heart and the count at once, then takes likes_count from the response', async () => {
    const { states, likeCalls } = setup()
    expect(states.likeView(article)).toEqual({ liked: false, count: 3, pending: false })

    const done = states.toggleLike(article)
    expect(states.likeView(article)).toEqual({ liked: true, count: 4, pending: true })
    expect(likeCalls).toHaveLength(1)
    expect(likeCalls[0]).toMatchObject({ id: 8, liked: true })

    // Someone else liked it meanwhile: the API's total is the final value.
    likeCalls[0]!.result.resolve({ liked: true, likes_count: 6 })
    await done
    expect(states.likeView(article)).toEqual({ liked: true, count: 6, pending: false })

    // And back: DELETE, optimistic -1.
    const undo = states.toggleLike(article)
    expect(states.likeView(article)).toEqual({ liked: false, count: 5, pending: true })
    expect(likeCalls[1]).toMatchObject({ id: 8, liked: false })
    likeCalls[1]!.result.resolve({ liked: false, likes_count: 5 })
    await undo
    expect(states.likeView(article)).toEqual({ liked: false, count: 5, pending: false })
  })

  it('rolls back the heart and the count when the request fails, and reports the error', async () => {
    const { states, likeCalls, onLikeError } = setup()
    const done = states.toggleLike(article)
    expect(states.likeView(article).liked).toBe(true)

    const error = new Error('502')
    likeCalls[0]!.result.reject(error)
    await done
    expect(states.likeView(article)).toEqual({ liked: false, count: 3, pending: false })
    expect(onLikeError).toHaveBeenCalledExactlyOnceWith(error, true)
  })

  it('rolls back to the previous confirmed state, not to the article data', async () => {
    const { states, likeCalls } = setup()
    const first = states.toggleLike(article)
    likeCalls[0]!.result.resolve({ liked: true, likes_count: 4 })
    await first

    const second = states.toggleLike(article)
    expect(states.likeView(article)).toEqual({ liked: false, count: 3, pending: true })
    likeCalls[1]!.result.reject(new Error('offline'))
    await second
    expect(states.likeView(article)).toEqual({ liked: true, count: 4, pending: false })
  })

  it('ignores clicks while the request is in flight (a double click sends one request)', async () => {
    const { states, likeCalls, setLike } = setup()
    const first = states.toggleLike(article)
    const second = states.toggleLike(article)
    void states.toggleLike(article)
    expect(setLike).toHaveBeenCalledTimes(1)
    expect(states.likeView(article)).toEqual({ liked: true, count: 4, pending: true })

    likeCalls[0]!.result.resolve({ liked: true, likes_count: 4 })
    await Promise.all([first, second])
    expect(states.likeView(article)).toEqual({ liked: true, count: 4, pending: false })

    // Once it is done, the next click works again.
    void states.toggleLike(article)
    expect(setLike).toHaveBeenCalledTimes(2)
  })

  it('does not block other articles while one is pending', () => {
    const { states, setLike } = setup()
    void states.toggleLike(article)
    void states.toggleLike({ id: 9, likes_count: 0 })
    expect(setLike).toHaveBeenCalledTimes(2)
  })

  it('never shows a negative count', async () => {
    const { states } = setup()
    // Liked state says liked, but the (stale) count is 0.
    await states.loadStates(1, [2])
    void states.toggleLike({ id: 2, likes_count: 0 })
    expect(states.likeView({ id: 2, likes_count: 0 }).count).toBe(0)
  })

  it('uses a refetched likes_count over an older override', async () => {
    const { states, likeCalls } = setup()
    const done = states.toggleLike(article)
    likeCalls[0]!.result.resolve({ liked: true, likes_count: 4 })
    await done
    expect(states.likeView({ id: 8, likes_count: 3 }).count).toBe(4)
    // The article was fetched again and has a newer total.
    expect(states.likeView({ id: 8, likes_count: 9 }).count).toBe(9)
  })
})

describe('toggleBookmark', () => {
  it('updates the icon at once, then keeps what the API answered', async () => {
    const { states, bookmarkCalls } = setup()
    expect(states.bookmarkView(article)).toEqual({ bookmarked: false, pending: false })

    const done = states.toggleBookmark(article)
    expect(states.bookmarkView(article)).toEqual({ bookmarked: true, pending: true })
    expect(bookmarkCalls[0]).toMatchObject({ id: 8, bookmarked: true })
    bookmarkCalls[0]!.result.resolve({ bookmarked: true, bookmarked_at: SAVED_AT })
    await done
    expect(states.bookmarkView(article)).toEqual({ bookmarked: true, pending: false })

    const undo = states.toggleBookmark(article)
    expect(states.bookmarkView(article)).toEqual({ bookmarked: false, pending: true })
    expect(bookmarkCalls[1]).toMatchObject({ id: 8, bookmarked: false })
    bookmarkCalls[1]!.result.resolve({ bookmarked: false, bookmarked_at: null })
    await undo
    expect(states.bookmarkView(article)).toEqual({ bookmarked: false, pending: false })
  })

  it('rolls back to the previous state when the request fails, and reports the error', async () => {
    const { states, bookmarkCalls, onBookmarkError } = setup()
    await states.loadStates(1, [3])
    expect(states.bookmarkView({ id: 3 }).bookmarked).toBe(true)

    const done = states.toggleBookmark({ id: 3 })
    expect(states.bookmarkView({ id: 3 }).bookmarked).toBe(false)
    const error = new Error('404')
    bookmarkCalls[0]!.result.reject(error)
    await done
    expect(states.bookmarkView({ id: 3 })).toEqual({ bookmarked: true, pending: false })
    // The click wanted to remove it.
    expect(onBookmarkError).toHaveBeenCalledExactlyOnceWith(error, false)
  })

  it('ignores clicks while the request is in flight', async () => {
    const { states, bookmarkCalls, setBookmark } = setup()
    const first = states.toggleBookmark(article)
    void states.toggleBookmark(article)
    expect(setBookmark).toHaveBeenCalledTimes(1)
    bookmarkCalls[0]!.result.resolve({ bookmarked: true, bookmarked_at: SAVED_AT })
    await first
    void states.toggleBookmark(article)
    expect(setBookmark).toHaveBeenCalledTimes(2)
  })

  it('is independent of the heart: a pending like does not block the bookmark, and the other way round', async () => {
    const { states, likeCalls, bookmarkCalls, setLike, setBookmark } = setup()
    const like = states.toggleLike(article)
    const bookmark = states.toggleBookmark(article)
    expect(setLike).toHaveBeenCalledTimes(1)
    expect(setBookmark).toHaveBeenCalledTimes(1)
    expect(states.likeView(article)).toEqual({ liked: true, count: 4, pending: true })
    expect(states.bookmarkView(article)).toEqual({ bookmarked: true, pending: true })

    // The bookmark fails: only the bookmark rolls back.
    bookmarkCalls[0]!.result.reject(new Error('502'))
    await bookmark
    expect(states.bookmarkView(article)).toEqual({ bookmarked: false, pending: false })
    expect(states.likeView(article)).toEqual({ liked: true, count: 4, pending: true })

    likeCalls[0]!.result.resolve({ liked: true, likes_count: 4 })
    await like
    expect(states.likeView(article)).toEqual({ liked: true, count: 4, pending: false })
    expect(states.bookmarkView(article).bookmarked).toBe(false)
  })
})

describe('loadStates', () => {
  it('fills in the hearts and the bookmarks from one request for all ids', async () => {
    const { states, fetchStates } = setup()
    const ids = [1, 2, 3, 4, 6]
    await states.loadStates(1, ids)
    expect(fetchStates).toHaveBeenCalledTimes(1)
    expect(fetchStates.mock.calls[0]![0]).toEqual(ids)
    expect(ids.map((id) => states.likeView({ id, likes_count: 1 }).liked)).toEqual([false, true, false, true, true])
    expect(ids.map((id) => states.bookmarkView({ id }).bookmarked)).toEqual([false, false, true, false, true])
  })

  it('does not ask again for the same user and ids, also while in flight', async () => {
    const { states, fetchStates } = setup()
    await Promise.all([states.loadStates(1, [1, 2]), states.loadStates(1, [1, 2])])
    await states.loadStates(1, [1, 2, 2])
    expect(fetchStates).toHaveBeenCalledTimes(1)
  })

  it('sends nothing for guests or an empty page', async () => {
    const { states, fetchStates } = setup()
    await states.loadStates(null, [1, 2])
    await states.loadStates(1, [])
    expect(fetchStates).not.toHaveBeenCalled()
  })

  it('sends at most 100 distinct ids', async () => {
    const { states, fetchStates } = setup()
    const ids = Array.from({ length: 120 }, (_, i) => i + 1)
    await states.loadStates(1, [...ids, 1, 2])
    expect(fetchStates.mock.calls[0]![0]).toHaveLength(100)
  })

  it('forgets the hearts and the bookmarks on logout or another user', async () => {
    const { states, fetchStates } = setup()
    await states.loadStates(1, [6])
    expect(states.likeView({ id: 6, likes_count: 1 }).liked).toBe(true)
    expect(states.bookmarkView({ id: 6 }).bookmarked).toBe(true)
    states.setUser(null)
    expect(states.likeView({ id: 6, likes_count: 1 }).liked).toBe(false)
    expect(states.bookmarkView({ id: 6 }).bookmarked).toBe(false)
    expect(fetchStates).toHaveBeenCalledTimes(1)
    await states.loadStates(2, [6])
    expect(fetchStates).toHaveBeenCalledTimes(2)
  })

  it('keeps a heart clicked while the load was in flight', async () => {
    const load = deferred<ArticleStatesResponse>()
    const { states, likeCalls } = setup({ fetchStates: () => load.promise })
    const loading = states.loadStates(1, [8])
    const click = states.toggleLike(article)
    likeCalls[0]!.result.resolve({ liked: true, likes_count: 4 })
    await click
    // The load started before the like, so it does not know about it.
    load.resolve(answer([]))
    await loading
    expect(states.likeView(article).liked).toBe(true)
  })

  it('keeps only the flag that was clicked during the load', async () => {
    const load = deferred<ArticleStatesResponse>()
    const { states, bookmarkCalls } = setup({ fetchStates: () => load.promise })
    const loading = states.loadStates(1, [8])
    // Bookmark clicked during the load (and still in flight).
    void states.toggleBookmark(article)
    // The load says: liked, not bookmarked.
    load.resolve(answer([8], []))
    await loading
    expect(states.bookmarkView(article)).toEqual({ bookmarked: true, pending: true })
    // The heart was not clicked, so the load fills it in.
    expect(states.likeView(article).liked).toBe(true)
    bookmarkCalls[0]!.result.resolve({ bookmarked: true, bookmarked_at: SAVED_AT })
  })

  it('drops a late response for an older page', async () => {
    const first = deferred<ArticleStatesResponse>()
    const second = deferred<ArticleStatesResponse>()
    const responses = [first, second]
    const { states } = setup({ fetchStates: () => responses.shift()!.promise })
    const page1 = states.loadStates(1, [1, 2])
    const page2 = states.loadStates(1, [3, 4])
    second.resolve(answer([3], [4]))
    first.resolve(answer([1, 2], [1, 2]))
    await Promise.all([page1, page2])
    expect(states.likeView({ id: 1, likes_count: 0 }).liked).toBe(false)
    expect(states.bookmarkView({ id: 1 }).bookmarked).toBe(false)
    expect(states.likeView({ id: 3, likes_count: 0 }).liked).toBe(true)
    expect(states.bookmarkView({ id: 4 }).bookmarked).toBe(true)
  })

  it('tries again after a failed load', async () => {
    const fetchStates = vi.fn().mockRejectedValueOnce(new Error('502')).mockResolvedValue(answer([1], [1]))
    const { states } = setup({ fetchStates })
    await states.loadStates(1, [1])
    expect(states.likeView({ id: 1, likes_count: 0 }).liked).toBe(false)
    await states.loadStates(1, [1])
    expect(fetchStates).toHaveBeenCalledTimes(2)
    expect(states.likeView({ id: 1, likes_count: 0 }).liked).toBe(true)
    expect(states.bookmarkView({ id: 1 }).bookmarked).toBe(true)
  })
})

describe('seed (a list fetched as the user, e.g. GET /me/bookmarks)', () => {
  const saved = [
    { id: 1, liked: true, bookmarked: true },
    { id: 2, liked: false, bookmarked: true },
  ]

  it('fills in both icons without a request, and the same ids count as loaded', async () => {
    const { states, fetchStates } = setup()
    states.seed(1, states.stamp(), saved)
    expect(states.likeView({ id: 1, likes_count: 1 }).liked).toBe(true)
    expect(states.likeView({ id: 2, likes_count: 1 }).liked).toBe(false)
    expect(states.bookmarkView({ id: 1 }).bookmarked).toBe(true)
    expect(states.bookmarkView({ id: 2 }).bookmarked).toBe(true)

    await states.loadStates(1, [1, 2])
    expect(fetchStates).not.toHaveBeenCalled()
    // Other ids (the next page) are loaded as usual.
    await states.loadStates(1, [3])
    expect(fetchStates).toHaveBeenCalledOnce()
  })

  it('keeps an icon clicked after the list request started', async () => {
    const { states, bookmarkCalls } = setup()
    await states.loadStates(1, [8])
    const since = states.stamp()
    // While GET /me/bookmarks runs, the user removes article 8 elsewhere.
    void states.toggleBookmark(article)
    bookmarkCalls[0]!.result.resolve({ bookmarked: false, bookmarked_at: null })
    await settle()
    // The list (older than the click) still has it.
    states.seed(1, since, [{ id: 8, liked: true, bookmarked: true }])
    expect(states.bookmarkView(article).bookmarked).toBe(false)
    // The heart wasn't clicked: the list fills it in.
    expect(states.likeView(article).liked).toBe(true)
  })

  it('drops a load in flight for other ids, and starts over for another user', async () => {
    const load = deferred<ArticleStatesResponse>()
    const { states } = setup({ fetchStates: () => load.promise })
    const loading = states.loadStates(1, [5])
    states.seed(1, states.stamp(), saved)
    load.resolve(answer([5], [5]))
    await loading
    expect(states.likeView({ id: 5, likes_count: 0 }).liked).toBe(false)

    states.seed(2, states.stamp(), [{ id: 3, liked: false, bookmarked: true }])
    expect(states.bookmarkView({ id: 1 }).bookmarked).toBe(false)
    expect(states.bookmarkView({ id: 3 }).bookmarked).toBe(true)
  })
})

describe('bookmarkedAt', () => {
  it('is unknown until a bookmark response, then follows it', async () => {
    const { states, bookmarkCalls } = setup()
    expect(states.bookmarkedAt(8)).toBeUndefined()
    const save = states.toggleBookmark(article)
    bookmarkCalls[0]!.result.resolve({ bookmarked: true, bookmarked_at: SAVED_AT })
    await save
    expect(states.bookmarkedAt(8)).toBe(SAVED_AT)
    const remove = states.toggleBookmark(article)
    bookmarkCalls[1]!.result.resolve({ bookmarked: false, bookmarked_at: null })
    await remove
    expect(states.bookmarkedAt(8)).toBeNull()
  })

  it('is not changed by a failed request, and is forgotten on logout', async () => {
    const { states, bookmarkCalls } = setup()
    const save = states.toggleBookmark(article)
    bookmarkCalls[0]!.result.resolve({ bookmarked: true, bookmarked_at: SAVED_AT })
    await save
    const remove = states.toggleBookmark(article)
    bookmarkCalls[1]!.result.reject(new Error('502'))
    await remove
    expect(states.bookmarkedAt(8)).toBe(SAVED_AT)
    states.setUser(1)
    expect(states.bookmarkedAt(8)).toBeUndefined()
  })
})

describe('watchArticleStates', () => {
  // A list page: the user (null = guest or unknown) and the ids shown (null
  // while the list loads).
  function page(initialIds: number[] | null = [1, 2, 3]) {
    const { states, fetchStates } = setup()
    const userId = ref<number | null>(null)
    const ids = ref<number[] | null>(initialIds)
    const scope = effectScope()
    scope.run(() => watchArticleStates(states, userId, ids))
    return { states, fetchStates, userId, ids, scope }
  }

  it('sends nothing while auth is unknown or for a guest (as during SSR and hydration)', async () => {
    const { fetchStates, scope } = page()
    await settle()
    expect(fetchStates).not.toHaveBeenCalled()
    scope.stop()
  })

  it('makes exactly one request per page once the user is known', async () => {
    const { fetchStates, userId, ids, scope } = page()
    userId.value = 1
    await settle()
    expect(fetchStates).toHaveBeenCalledTimes(1)
    expect(fetchStates.mock.calls[0]![0]).toEqual([1, 2, 3])

    // Pagination: loading, then the next page → one more request.
    ids.value = null
    await settle()
    ids.value = [4, 5, 6]
    await settle()
    expect(fetchStates).toHaveBeenCalledTimes(2)
    expect(fetchStates.mock.calls[1]![0]).toEqual([4, 5, 6])

    // The same list again (e.g. a refetch) → nothing new.
    ids.value = null
    await settle()
    ids.value = [4, 5, 6]
    await settle()
    expect(fetchStates).toHaveBeenCalledTimes(2)
    scope.stop()
  })

  it('on login, waits for the refetched list instead of loading the old one too', async () => {
    const { fetchStates, userId, ids, scope } = page([1, 2, 3])
    // In the same tick: the user becomes known and the page starts its refetch.
    userId.value = 7
    ids.value = null
    await settle()
    expect(fetchStates).not.toHaveBeenCalled()

    // The refetch includes the user's private article 9.
    ids.value = [9, 1, 2, 3]
    await settle()
    expect(fetchStates).toHaveBeenCalledExactlyOnceWith([9, 1, 2, 3], expect.any(AbortSignal))
    scope.stop()
  })

  it('clears both icons on logout without a request, and reloads them on the next login', async () => {
    const { states, fetchStates, userId, scope } = page([6])
    userId.value = 1
    await settle()
    expect(states.likeView({ id: 6, likes_count: 1 }).liked).toBe(true)
    expect(states.bookmarkView({ id: 6 }).bookmarked).toBe(true)

    userId.value = null
    await settle()
    expect(states.likeView({ id: 6, likes_count: 1 }).liked).toBe(false)
    expect(states.bookmarkView({ id: 6 }).bookmarked).toBe(false)
    expect(fetchStates).toHaveBeenCalledTimes(1)

    userId.value = 1
    await settle()
    expect(fetchStates).toHaveBeenCalledTimes(2)
    expect(states.bookmarkView({ id: 6 }).bookmarked).toBe(true)
    scope.stop()
  })
})
