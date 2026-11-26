import { parseSiteUrl } from '#shared/utils/site-url'

// The site's public origin for absolute URLs (canonical, og:url, og:image).
// Production: NUXT_PUBLIC_SITE_URL only (the server refuses to serve pages
// without it, see server/middleware/00.require-site-url.ts). Development: the
// request's origin when it is not set.
export function useSiteUrl(): string {
  const configured = parseSiteUrl(useRuntimeConfig().public.siteUrl)
  if (configured) return configured
  if (import.meta.dev) return useRequestURL().origin
  throw createError({ statusCode: 500, statusMessage: 'NUXT_PUBLIC_SITE_URL is not set' })
}
