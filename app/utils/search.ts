import { pageParams, pageQuery } from './pagination'

// Full-text search: GET /articles?q=... (the normal list endpoint, same
// pagination and meta; see "Search" in MIGRATION.md).
export const MIN_SEARCH_LENGTH = 2 // ours: shorter queries are not searched
export const MAX_SEARCH_LENGTH = 100 // Rails cuts q to 100 characters
export const SUGGESTION_COUNT = 5 // header dropdown (per_page)
export const SEARCH_DEBOUNCE_MS = 300

// The query the way Rails sees it: trimmed (Unicode whitespace too), runs of
// whitespace as one space, at most 100 characters. Anything that is not a
// string (a missing ?q=, or ?q=a&q=b, which the router gives as an array) is
// "no query", like Rails treats a non-string q.
export function normalizeSearchQuery(value: unknown): string {
  if (typeof value !== 'string') return ''
  const collapsed = value.replace(/\s+/gu, ' ').trim()
  return Array.from(collapsed).slice(0, MAX_SEARCH_LENGTH).join('').trim()
}

// Long enough to search (counted in characters, so "Đà" is 2).
export function isSearchable(query: string): boolean {
  return Array.from(query).length >= MIN_SEARCH_LENGTH
}

// The query to search for from the route's ?q=, or '' for the normal list
// (missing, or too short).
export function routeSearchQuery(query: Record<string, unknown>): string {
  const q = normalizeSearchQuery(query.q)
  return isSearchable(q) ? q : ''
}

// The /articles query for a search (or the normal list when q is ''), page
// and page size included. Defaults are left out to keep the URL short.
export function articleListQuery(q: string, page: number, perPage: number): Record<string, string> {
  return { ...(q ? { q } : {}), ...pageQuery(page, perPage) }
}

// The /articles query after the search input changed: the new q, back to
// page 1, the same page size.
export function searchInputQuery(current: Record<string, unknown>, q: string): Record<string, string> {
  return articleListQuery(q, 1, pageParams(current).perPage)
}

// The results page for a query.
export function searchLocation(q: string) {
  return { path: '/articles', query: { q } }
}
