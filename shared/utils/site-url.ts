// NUXT_PUBLIC_SITE_URL, e.g. "https://blog.example.com", normalized to an
// origin without a trailing slash. Returns null when it is empty or not an
// absolute http(s) URL. Used by the server check (require-site-url) and by the
// app's useSiteUrl().
export function parseSiteUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.origin
  } catch {
    return null
  }
}
