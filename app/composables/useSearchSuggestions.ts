import { tryOnScopeDispose, watchDebounced } from '@vueuse/core'
import { computed, ref, shallowRef, type Ref } from 'vue'

import type { ArticleListItem, ArticlesResponse } from '~/types'
import { createLatestRequest } from '~/utils/latest-request'
import { SEARCH_DEBOUNCE_MS, isSearchable, normalizeSearchQuery } from '~/utils/search'

// Live search suggestions for a text input (the header search).
//
// - Searches 300 ms after the last keystroke (watchDebounced), so typing a
//   word sends one request, and only once the trimmed query has 2+ characters.
// - Only the latest request counts (createLatestRequest): a new search aborts
//   the one in flight, and a late response of an older one is dropped.
//
// `search` does the request, e.g. (q, signal) => $api('/articles', { query: { q, per_page: 5 }, signal }).
// Plain Vue + VueUse (explicit imports), so it is unit tested without Nuxt.
export type SearchFetcher = (query: string, signal: AbortSignal) => Promise<ArticlesResponse>

export function useSearchSuggestions(input: Ref<string>, search: SearchFetcher, { debounce = SEARCH_DEBOUNCE_MS } = {}) {
  // The query of the results below (or of the request in flight).
  const query = ref('')
  const articles = shallowRef<ArticleListItem[]>([])
  const total = ref(0)
  const status = ref<'idle' | 'pending' | 'success' | 'error'>('idle')
  const latest = createLatestRequest()

  const current = computed(() => normalizeSearchQuery(input.value))
  // Long enough to search: otherwise there is nothing to show.
  const active = computed(() => isSearchable(current.value))
  // Waiting for the debounce or for the response: the results below are not
  // (yet) for what is in the input.
  const loading = computed(() => active.value && (current.value !== query.value || status.value === 'pending'))

  function reset() {
    latest.cancel()
    query.value = ''
    articles.value = []
    total.value = 0
    status.value = 'idle'
  }

  async function run(value: string) {
    const q = normalizeSearchQuery(value)
    if (!isSearchable(q)) return reset()
    // e.g. "rails" → "rails " (same query), or typed and deleted again.
    if (q === query.value && status.value !== 'error') return

    query.value = q
    status.value = 'pending'
    const result = await latest.run((signal) => search(q, signal))
    if (result.status === 'stale') return
    if (result.status === 'ok') {
      articles.value = result.value.articles
      total.value = result.value.meta.total_count
      status.value = 'success'
    } else {
      articles.value = []
      total.value = 0
      status.value = 'error'
    }
  }

  watchDebounced(input, (value) => run(value), { debounce })
  tryOnScopeDispose(() => latest.cancel())

  return { query, articles, total, status, active, loading, reset }
}
