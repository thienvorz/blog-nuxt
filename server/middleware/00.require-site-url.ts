import { parseSiteUrl } from '../../shared/utils/site-url'

// Production must know its public origin (NUXT_PUBLIC_SITE_URL): canonical and
// Open Graph URLs are built from it. Deriving it from the Host header instead
// would let a spoofed Host end up in (possibly cached) SSR pages.
//
// On Workers, environment variables only exist while a request is handled, so
// "fail at startup" means: every request fails with this message until the
// variable is set. Development falls back to the request origin (useSiteUrl).
// The "00." prefix makes this middleware run before the others.
//
// It answers with plain text instead of throwing: a thrown error makes Nuxt
// render its error page through an internal request, which passes through this
// middleware again and never completes.
export default defineEventHandler((event) => {
  if (import.meta.dev) return

  const { siteUrl } = useRuntimeConfig(event).public
  if (parseSiteUrl(siteUrl)) return

  const message = 'Server misconfigured: NUXT_PUBLIC_SITE_URL is missing or invalid. See DEPLOY.md.'
  console.error(`[config] ${message} Current value: ${JSON.stringify(siteUrl)}`)
  setResponseStatus(event, 500, 'Server misconfigured')
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-store')
  return message
})
