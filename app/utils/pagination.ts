// Page-number pagination in the URL (?page=2&per_page=20), for the lists of
// the Paginatable concern: GET /articles and GET /users/:username.
export const DEFAULT_PER_PAGE = 10 // Paginatable::DEFAULT_PER_PAGE
export const MAX_PER_PAGE = 100 // Paginatable::MAX_PER_PAGE

function positiveInt(value: unknown, fallback: number): number {
  const raw = Array.isArray(value) ? value[0] : value
  const number = typeof raw === 'string' ? Number(raw) : Number.NaN
  return Number.isInteger(number) && number > 0 ? number : fallback
}

// The page and page size from the route's query. Anything invalid falls back
// to the defaults; per_page is capped like the API caps it.
export function pageParams(query: Record<string, unknown>): { page: number; perPage: number } {
  return {
    page: positiveInt(query.page, 1),
    perPage: Math.min(positiveInt(query.per_page, DEFAULT_PER_PAGE), MAX_PER_PAGE),
  }
}

// The query for a page. Defaults are left out to keep the URL short.
export function pageQuery(page: number, perPage: number): Record<string, string> {
  return {
    ...(page > 1 ? { page: String(page) } : {}),
    ...(perPage !== DEFAULT_PER_PAGE ? { per_page: String(perPage) } : {}),
  }
}

// Past the last page (e.g. ?page=99 of 3): the page to go to instead, or null.
export function lastPageRedirect(meta: { total_count: number; total_pages: number } | undefined, page: number): number | null {
  if (!meta || meta.total_count === 0 || page <= meta.total_pages) return null
  return meta.total_pages
}
