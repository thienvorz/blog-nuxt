import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'

import type { LikeResponse } from '../../app/types'
import { createArticleLikes, watchLikedState, type ArticleLikesOptions } from '../../app/utils/article-likes'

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

function setup(overrides: Partial<ArticleLikesOptions> = {}) {
  const likeCalls: { id: number; liked: boolean; result: ReturnType<typeof deferred<LikeResponse>> }[] = []
  const setLike = vi.fn((id: number, liked: boolean) => {
    const result = deferred<LikeResponse>()
    likeCalls.push({ id, liked, result })
    return result.promise
  })
  const fetchLiked = vi.fn(async (ids: number[]) => ids.filter((id) => id % 2 === 0))
  const onError = vi.fn()
  const likes = createArticleLikes({ setLike, fetchLiked, onError, ...overrides })
  return { likes, likeCalls, setLike, fetchLiked, onError }
}

const article = { id: 8, likes_count: 3 }

describe('toggle', () => {
  it('updates the heart and the count at once, then takes likes_count from the response', async () => {
    const { likes, likeCalls } = setup()
    expect(likes.view(article)).toEqual({ liked: false, count: 3, pending: false })

    const done = likes.toggle(article)
    expect(likes.view(article)).toEqual({ liked: true, count: 4, pending: true })
    expect(likeCalls).toHaveLength(1)
    expect(likeCalls[0]).toMatchObject({ id: 8, liked: true })

    // Someone else liked it meanwhile: the API's total is the final value.
    likeCalls[0]!.result.resolve({ liked: true, likes_count: 6 })
    await done
    expect(likes.view(article)).toEqual({ liked: true, count: 6, pending: false })

    // And back: DELETE, optimistic -1.
    const undo = likes.toggle(article)
    expect(likes.view(article)).toEqual({ liked: false, count: 5, pending: true })
    expect(likeCalls[1]).toMatchObject({ id: 8, liked: false })
    likeCalls[1]!.result.resolve({ liked: false, likes_count: 5 })
    await undo
    expect(likes.view(article)).toEqual({ liked: false, count: 5, pending: false })
  })

  it('rolls back the heart and the count when the request fails, and reports the error', async () => {
    const { likes, likeCalls, onError } = setup()
    const done = likes.toggle(article)
    expect(likes.view(article).liked).toBe(true)

    const error = new Error('502')
    likeCalls[0]!.result.reject(error)
    await done
    expect(likes.view(article)).toEqual({ liked: false, count: 3, pending: false })
    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
  })

  it('rolls back to the previous confirmed state, not to the article data', async () => {
    const { likes, likeCalls } = setup()
    const first = likes.toggle(article)
    likeCalls[0]!.result.resolve({ liked: true, likes_count: 4 })
    await first

    const second = likes.toggle(article)
    expect(likes.view(article)).toEqual({ liked: false, count: 3, pending: true })
    likeCalls[1]!.result.reject(new Error('offline'))
    await second
    expect(likes.view(article)).toEqual({ liked: true, count: 4, pending: false })
  })

  it('ignores clicks while the request is in flight (a double click sends one request)', async () => {
    const { likes, likeCalls, setLike } = setup()
    const first = likes.toggle(article)
    const second = likes.toggle(article)
    void likes.toggle(article)
    expect(setLike).toHaveBeenCalledTimes(1)
    expect(likes.view(article)).toEqual({ liked: true, count: 4, pending: true })

    likeCalls[0]!.result.resolve({ liked: true, likes_count: 4 })
    await Promise.all([first, second])
    expect(likes.view(article)).toEqual({ liked: true, count: 4, pending: false })

    // Once it is done, the next click works again.
    void likes.toggle(article)
    expect(setLike).toHaveBeenCalledTimes(2)
  })

  it('does not block other articles while one is pending', () => {
    const { likes, setLike } = setup()
    void likes.toggle(article)
    void likes.toggle({ id: 9, likes_count: 0 })
    expect(setLike).toHaveBeenCalledTimes(2)
  })

  it('never shows a negative count', () => {
    const { likes } = setup()
    likes.setUser(1)
    // Liked state says liked, but the (stale) count is 0.
    return likes.loadLiked(1, [2]).then(() => {
      void likes.toggle({ id: 2, likes_count: 0 })
      expect(likes.view({ id: 2, likes_count: 0 }).count).toBe(0)
    })
  })

  it('uses a refetched likes_count over an older override', async () => {
    const { likes, likeCalls } = setup()
    const done = likes.toggle(article)
    likeCalls[0]!.result.resolve({ liked: true, likes_count: 4 })
    await done
    expect(likes.view({ id: 8, likes_count: 3 }).count).toBe(4)
    // The article was fetched again and has a newer total.
    expect(likes.view({ id: 8, likes_count: 9 }).count).toBe(9)
  })
})

describe('loadLiked', () => {
  it('fills in the hearts from one request for all ids', async () => {
    const { likes, fetchLiked } = setup()
    await likes.loadLiked(1, [1, 2, 3, 4])
    expect(fetchLiked).toHaveBeenCalledTimes(1)
    expect(fetchLiked.mock.calls[0]![0]).toEqual([1, 2, 3, 4])
    expect([1, 2, 3, 4].map((id) => likes.view({ id, likes_count: 1 }).liked)).toEqual([false, true, false, true])
  })

  it('does not ask again for the same user and ids, also while in flight', async () => {
    const { likes, fetchLiked } = setup()
    await Promise.all([likes.loadLiked(1, [1, 2]), likes.loadLiked(1, [1, 2])])
    await likes.loadLiked(1, [1, 2, 2])
    expect(fetchLiked).toHaveBeenCalledTimes(1)
  })

  it('sends nothing for guests or an empty page', async () => {
    const { likes, fetchLiked } = setup()
    await likes.loadLiked(null, [1, 2])
    await likes.loadLiked(1, [])
    expect(fetchLiked).not.toHaveBeenCalled()
  })

  it('sends at most 100 distinct ids', async () => {
    const { likes, fetchLiked } = setup()
    const ids = Array.from({ length: 120 }, (_, i) => i + 1)
    await likes.loadLiked(1, [...ids, 1, 2])
    expect(fetchLiked.mock.calls[0]![0]).toHaveLength(100)
  })

  it('forgets the liked state on logout or another user', async () => {
    const { likes, fetchLiked } = setup()
    await likes.loadLiked(1, [2])
    expect(likes.view({ id: 2, likes_count: 1 }).liked).toBe(true)
    likes.setUser(null)
    expect(likes.view({ id: 2, likes_count: 1 }).liked).toBe(false)
    await likes.loadLiked(2, [2])
    expect(fetchLiked).toHaveBeenCalledTimes(2)
  })

  it('keeps a heart clicked while the load was in flight', async () => {
    const load = deferred<number[]>()
    const { likes, likeCalls } = setup({ fetchLiked: () => load.promise })
    const loading = likes.loadLiked(1, [8])
    const click = likes.toggle(article)
    likeCalls[0]!.result.resolve({ liked: true, likes_count: 4 })
    await click
    // The load started before the like, so it does not know about it.
    load.resolve([])
    await loading
    expect(likes.view(article).liked).toBe(true)
  })

  it('drops a late response for an older page', async () => {
    const first = deferred<number[]>()
    const second = deferred<number[]>()
    const responses = [first, second]
    const { likes } = setup({ fetchLiked: () => responses.shift()!.promise })
    const page1 = likes.loadLiked(1, [1, 2])
    const page2 = likes.loadLiked(1, [3, 4])
    second.resolve([3])
    first.resolve([1, 2])
    await Promise.all([page1, page2])
    expect(likes.view({ id: 1, likes_count: 0 }).liked).toBe(false)
    expect(likes.view({ id: 3, likes_count: 0 }).liked).toBe(true)
  })

  it('tries again after a failed load', async () => {
    const fetchLiked = vi.fn().mockRejectedValueOnce(new Error('502')).mockResolvedValue([1])
    const { likes } = setup({ fetchLiked })
    await likes.loadLiked(1, [1])
    expect(likes.view({ id: 1, likes_count: 0 }).liked).toBe(false)
    await likes.loadLiked(1, [1])
    expect(fetchLiked).toHaveBeenCalledTimes(2)
    expect(likes.view({ id: 1, likes_count: 0 }).liked).toBe(true)
  })
})

describe('watchLikedState', () => {
  // A list page: the user (null = guest or unknown) and the ids shown (null
  // while the list loads).
  function page(initialIds: number[] | null = [1, 2, 3]) {
    const { likes, fetchLiked } = setup()
    const userId = ref<number | null>(null)
    const ids = ref<number[] | null>(initialIds)
    const scope = effectScope()
    scope.run(() => watchLikedState(likes, userId, ids))
    return { likes, fetchLiked, userId, ids, scope }
  }

  it('sends nothing while auth is unknown or for a guest (as during SSR and hydration)', async () => {
    const { fetchLiked, scope } = page()
    await settle()
    expect(fetchLiked).not.toHaveBeenCalled()
    scope.stop()
  })

  it('makes exactly one request per page once the user is known', async () => {
    const { fetchLiked, userId, ids, scope } = page()
    userId.value = 1
    await settle()
    expect(fetchLiked).toHaveBeenCalledTimes(1)
    expect(fetchLiked.mock.calls[0]![0]).toEqual([1, 2, 3])

    // Pagination: loading, then the next page → one more request.
    ids.value = null
    await settle()
    ids.value = [4, 5, 6]
    await settle()
    expect(fetchLiked).toHaveBeenCalledTimes(2)
    expect(fetchLiked.mock.calls[1]![0]).toEqual([4, 5, 6])

    // The same list again (e.g. a refetch) → nothing new.
    ids.value = null
    await settle()
    ids.value = [4, 5, 6]
    await settle()
    expect(fetchLiked).toHaveBeenCalledTimes(2)
    scope.stop()
  })

  it('on login, waits for the refetched list instead of loading the old one too', async () => {
    const { fetchLiked, userId, ids, scope } = page([1, 2, 3])
    // In the same tick: the user becomes known and the page starts its refetch.
    userId.value = 7
    ids.value = null
    await settle()
    expect(fetchLiked).not.toHaveBeenCalled()

    // The refetch includes the user's private article 9.
    ids.value = [9, 1, 2, 3]
    await settle()
    expect(fetchLiked).toHaveBeenCalledExactlyOnceWith([9, 1, 2, 3], expect.any(AbortSignal))
    scope.stop()
  })

  it('clears the hearts on logout and reloads them on the next login', async () => {
    const { likes, fetchLiked, userId, scope } = page([2])
    userId.value = 1
    await settle()
    expect(likes.view({ id: 2, likes_count: 1 }).liked).toBe(true)

    userId.value = null
    await settle()
    expect(likes.view({ id: 2, likes_count: 1 }).liked).toBe(false)
    expect(fetchLiked).toHaveBeenCalledTimes(1)

    userId.value = 1
    await settle()
    expect(fetchLiked).toHaveBeenCalledTimes(2)
    expect(likes.view({ id: 2, likes_count: 1 }).liked).toBe(true)
    scope.stop()
  })
})
