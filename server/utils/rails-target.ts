// Which request paths go to Rails, and where exactly. Kept free of h3/Nitro
// imports so it can be unit-tested (tests/server/rails-target.test.ts).

// /api/**: the JSON API. /rails/active_storage/**: image variants, which the
// API returns as relative URLs (/rails/active_storage/representations/proxy/...).
export const RAILS_PREFIXES = ['/api/', '/rails/active_storage/'] as const

export function isRailsPath(path: string): boolean {
  return RAILS_PREFIXES.some((prefix) => path.startsWith(prefix))
}

// The Rails URL for an incoming path such as "/api/v1/articles?page=2", or
// null when the path must not be proxied.
//
// The check runs on the URL *after* parsing, because the URL parser resolves
// "..", "%2e%2e" and backslashes: "/api/../up" or "/api/%2e%2e/up" would
// otherwise reach Rails routes outside the two prefixes.
export function railsTarget(path: string, railsUrl: string): string | null {
  if (!isRailsPath(path)) return null

  const base = new URL(railsUrl) // throws on an invalid NUXT_RAILS_URL
  const target = new URL(path, base.origin)

  if (target.origin !== base.origin || !isRailsPath(target.pathname)) return null
  return target.href
}
