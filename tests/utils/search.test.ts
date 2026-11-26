import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'

import { useSearchSuggestions, type SearchFetcher } from '../../app/composables/useSearchSuggestions'
import type { ArticleListItem, ArticlesResponse } from '../../app/types'
import { createLatestRequest } from '../../app/utils/latest-request'
import {
  articleListQuery,
  isSearchable,
  normalizeSearchQuery,
  routeSearchQuery,
  searchInputQuery,
} from '../../app/utils/search'

describe('normalizeSearchQuery', () => {
  it('trims and collapses whitespace like Rails, Unicode whitespace too', () => {
    expect(normalizeSearchQuery('  học   rails \n')).toBe('học rails')
    expect(normalizeSearchQuery(' rails　ruby ')).toBe('rails ruby')
  })

  it('cuts to 100 characters (code points)', () => {
    expect(Array.from(normalizeSearchQuery('ạ'.repeat(150)))).toHaveLength(100)
    expect(normalizeSearchQuery(`${'a'.repeat(99)} b`)).toBe('a'.repeat(99))
  })

  it('treats anything but a string as no query', () => {
    expect(normalizeSearchQuery(undefined)).toBe('')
    expect(normalizeSearchQuery(['a', 'b'])).toBe('')
    expect(normalizeSearchQuery(null)).toBe('')
  })
})

describe('isSearchable / routeSearchQuery', () => {
  it('needs 2 characters after trimming', () => {
    expect(isSearchable('')).toBe(false)
    expect(isSearchable('a')).toBe(false)
    expect(isSearchable('Đà')).toBe(true)
    expect(routeSearchQuery({ q: ' a ' })).toBe('')
    expect(routeSearchQuery({ q: ' ra  ils ' })).toBe('ra ils')
    expect(routeSearchQuery({})).toBe('')
  })
})

describe('articleListQuery / searchInputQuery', () => {
  it('keeps q and leaves defaults out', () => {
    expect(articleListQuery('rails', 2, 20)).toEqual({ q: 'rails', page: '2', per_page: '20' })
    expect(articleListQuery('rails', 1, 10)).toEqual({ q: 'rails' })
    expect(articleListQuery('', 3, 10)).toEqual({ page: '3' })
  })

  it('goes back to page 1 and keeps the page size when the search changes', () => {
    expect(searchInputQuery({ q: 'ra', page: '3', per_page: '20' }, 'rails')).toEqual({ q: 'rails', per_page: '20' })
    expect(searchInputQuery({ q: 'rails', page: '2' }, '')).toEqual({})
  })
})

describe('createLatestRequest', () => {
  it('reports an older response as stale, even if it ignores the abort signal', async () => {
    const latest = createLatestRequest()
    let resolveFirst!: (value: string) => void
    const first = latest.run(() => new Promise<string>((resolve) => (resolveFirst = resolve)))
    const second = latest.run(async () => 'second')
    resolveFirst('first')
    expect(await second).toEqual({ status: 'ok', value: 'second' })
    expect(await first).toEqual({ status: 'stale' })
  })

  it('aborts the previous request', async () => {
    const latest = createLatestRequest()
    let firstSignal!: AbortSignal
    const first = latest.run(
      (signal) =>
        new Promise((_resolve, reject) => {
          firstSignal = signal
          signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        }),
    )
    latest.run(async () => 'second')
    expect(firstSignal.aborted).toBe(true)
    expect(await first).toEqual({ status: 'stale' })
  })

  it('passes errors of the latest request on, and cancel() makes it stale', async () => {
    const latest = createLatestRequest()
    const error = new Error('boom')
    expect(await latest.run(() => Promise.reject(error))).toEqual({ status: 'error', error })
    const pending = latest.run(() => new Promise((resolve) => setTimeout(resolve, 0)))
    latest.cancel()
    expect(await pending).toEqual({ status: 'stale' })
  })
})

function article(id: number, title: string): ArticleListItem {
  return {
    id,
    title,
    excerpt: `About ${title}`,
    status: 'public',
    user_id: 1,
    author: { id: 1, username: 'alice', avatar: null },
    cover_image: null,
    created_at: '2026-11-20T10:00:00.000Z',
    updated_at: '2026-11-20T10:00:00.000Z',
  }
}

function response(...titles: string[]): ArticlesResponse {
  return {
    articles: titles.map((title, index) => article(index + 1, title)),
    meta: { page: 1, per_page: 5, total_count: titles.length, total_pages: 1 },
  }
}

// A fetcher whose responses the test resolves by hand, in any order.
function manualFetcher() {
  const calls: Array<{ query: string; signal: AbortSignal; resolve: (value: ArticlesResponse) => void }> = []
  const fetcher = vi.fn<SearchFetcher>(
    (query, signal) => new Promise<ArticlesResponse>((resolve) => calls.push({ query, signal, resolve })),
  )
  return { calls, fetcher }
}

describe('useSearchSuggestions', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function setup(fetcher: SearchFetcher) {
    const input = ref('')
    const scope = effectScope()
    const suggestions = scope.run(() => useSearchSuggestions(input, fetcher))!
    return { input, scope, suggestions }
  }

  // Types like a person: one character every `gap` ms.
  async function type(input: { value: string }, text: string, gap = 80) {
    for (let i = 1; i <= text.length; i++) {
      input.value = text.slice(0, i)
      await nextTick()
      await vi.advanceTimersByTimeAsync(gap)
    }
  }

  it('sends one request for rapid typing, 300 ms after the last keystroke', async () => {
    const { calls, fetcher } = manualFetcher()
    const { input, scope, suggestions } = setup(fetcher)

    await type(input, 'rails')
    expect(fetcher).not.toHaveBeenCalled()
    expect(suggestions.loading.value).toBe(true)

    await vi.advanceTimersByTimeAsync(300)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(calls[0]!.query).toBe('rails')

    calls[0]!.resolve(response('Rails tips'))
    await vi.runAllTimersAsync()
    expect(suggestions.status.value).toBe('success')
    expect(suggestions.loading.value).toBe(false)
    expect(suggestions.articles.value.map((a) => a.title)).toEqual(['Rails tips'])
    expect(suggestions.total.value).toBe(1)
    scope.stop()
  })

  it('does not search below 2 characters, and clears the results', async () => {
    const { calls, fetcher } = manualFetcher()
    const { input, scope, suggestions } = setup(fetcher)

    input.value = ' r '
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    expect(fetcher).not.toHaveBeenCalled()
    expect(suggestions.active.value).toBe(false)

    input.value = 'ra'
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    calls[0]!.resolve(response('Rails'))
    await vi.runAllTimersAsync()
    expect(suggestions.articles.value).toHaveLength(1)

    input.value = 'r'
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    expect(suggestions.articles.value).toEqual([])
    expect(suggestions.status.value).toBe('idle')
    expect(fetcher).toHaveBeenCalledTimes(1)
    scope.stop()
  })

  it("doesn't let a slow older response replace a newer result", async () => {
    const { calls, fetcher } = manualFetcher()
    const { input, scope, suggestions } = setup(fetcher)

    input.value = 'rails'
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    input.value = 'ruby'
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    expect(calls.map((call) => call.query)).toEqual(['rails', 'ruby'])
    // The older request was aborted.
    expect(calls[0]!.signal.aborted).toBe(true)
    expect(calls[1]!.signal.aborted).toBe(false)

    // The newer response first, then the older one (it ignored the abort).
    calls[1]!.resolve(response('Ruby basics'))
    await vi.runAllTimersAsync()
    calls[0]!.resolve(response('Rails tips', 'Rails guide'))
    await vi.runAllTimersAsync()

    expect(suggestions.query.value).toBe('ruby')
    expect(suggestions.articles.value.map((a) => a.title)).toEqual(['Ruby basics'])
    expect(suggestions.total.value).toBe(1)
    expect(suggestions.status.value).toBe('success')
    scope.stop()
  })

  it('ignores a response that arrives after the input became too short', async () => {
    const { calls, fetcher } = manualFetcher()
    const { input, scope, suggestions } = setup(fetcher)

    input.value = 'rails'
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    input.value = ''
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    calls[0]!.resolve(response('Rails tips'))
    await vi.runAllTimersAsync()

    expect(suggestions.articles.value).toEqual([])
    expect(suggestions.status.value).toBe('idle')
    scope.stop()
  })

  it("doesn't search again for the same query (trailing space, typed and deleted)", async () => {
    const { calls, fetcher } = manualFetcher()
    const { input, scope } = setup(fetcher)

    input.value = 'rails'
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    calls[0]!.resolve(response('Rails'))
    await vi.runAllTimersAsync()

    await type(input, 'rails x')
    input.value = 'rails '
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    expect(fetcher).toHaveBeenCalledTimes(1)
    scope.stop()
  })

  it('shows an error and retries on the next search', async () => {
    const fetcher = vi.fn<SearchFetcher>().mockRejectedValueOnce(new Error('down')).mockResolvedValue(response('Rails'))
    const { input, scope, suggestions } = setup(fetcher)

    input.value = 'rails'
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    expect(suggestions.status.value).toBe('error')
    expect(suggestions.loading.value).toBe(false)

    input.value = 'rails '
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    expect(suggestions.status.value).toBe('success')
    expect(fetcher).toHaveBeenCalledTimes(2)
    scope.stop()
  })
})
