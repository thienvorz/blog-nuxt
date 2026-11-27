import type { LocationQuery } from 'vue-router'

// Article page URLs: /articles/<path_param>, e.g. /articles/4-nuxt-and-vuejs.
// path_param ("<id>-<slug>") always comes from the API: slugs are made on the
// server only, never here.

// Rails' Article::PARAM_FORMAT: a leading id, then "-" or the end. Rails uses
// only that id, so "4", "4-" and "4-any-old-slug" are all article 4.
const PARAM_FORMAT = /^([1-9][0-9]{0,18})(?:-|$)/

// The numeric article id in a route param, or null (→ 404 without an API call).
// Stricter than Rails: ids above Number.MAX_SAFE_INTEGER are refused, since a
// JS number would round them to another id (JSON ids are numbers everywhere).
export function articleIdFromParam(param: unknown): number | null {
  if (typeof param !== 'string') return null
  const match = PARAM_FORMAT.exec(param)
  if (!match) return null
  const id = Number(match[1])
  return Number.isSafeInteger(id) ? id : null
}

export function articlePath(article: { path_param: string }): string {
  return `/articles/${article.path_param}`
}

// Where the detail page must redirect (301 in SSR) once the article has
// loaded: old /articles/4 links and stale slugs go to the current path_param,
// keeping the query and the hash. null = already canonical (or nothing loaded).
export function articleRedirectPath(
  param: unknown,
  article: { path_param: string } | null | undefined,
  query: LocationQuery = {},
  hash = '',
): { path: string; query: LocationQuery; hash: string } | null {
  if (!article || param === article.path_param) return null
  return { path: articlePath(article), query, hash }
}
