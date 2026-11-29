// The ?redirect= target after login or signup. It comes from the URL, so
// anyone can craft it: only paths on this site are accepted, never another
// origin ("//evil.com", "/\evil.com", "https://evil.com", "javascript:...").
// Anything else, and the login/signup pages themselves, falls back to the
// article list.
export const DEFAULT_REDIRECT = '/articles'

const AUTH_PAGES = ['/login', '/signup']

// A base that cannot appear in a real URL of this site, for parsing only.
const BASE = 'http://redirect.invalid'

export function safeRedirect(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string' || !raw.startsWith('/')) return DEFAULT_REDIRECT

  let url: URL
  try {
    // The URL parser strips tabs/newlines and treats "\" like "/", exactly as
    // the browser would, so "/\evil.com" and "/\t/evil.com" become
    // "//evil.com" here and fail the origin check.
    url = new URL(raw, BASE)
  } catch {
    return DEFAULT_REDIRECT
  }
  if (url.origin !== BASE) return DEFAULT_REDIRECT
  // Dot segments are resolved after the authority is parsed, so "/..//evil.com"
  // and "/./\evil.com" stay on BASE but end up with the path "//evil.com",
  // which is a protocol-relative URL to evil.com once returned. (The parser
  // has already turned "\" into "/"; checking both costs nothing.)
  if (/^\/[/\\]/.test(url.pathname)) return DEFAULT_REDIRECT

  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (AUTH_PAGES.includes(path.toLowerCase())) return DEFAULT_REDIRECT

  return `${url.pathname}${url.search}${url.hash}`
}

// Where a page that needs login sends a guest.
export function loginLocation(returnTo: string) {
  return { path: '/login', query: { redirect: returnTo } }
}
