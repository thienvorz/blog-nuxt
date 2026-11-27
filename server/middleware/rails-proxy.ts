import { DEFAULT_PROXY_TIMEOUT_MS, SSR_PROXY_TIMEOUT_MS, proxyToRails } from '../utils/rails-proxy'
import { isRailsPath } from '../utils/rails-target'
import { parseSiteUrl } from '../../shared/utils/site-url'

// Forwards /api/** and /rails/active_storage/** to Rails, so the browser only
// ever talks to this origin. That is required, not just convenient: the Rails
// API has no CORS setup, and the refresh-token cookie is SameSite=Strict with
// Path=/api/v1/auth, so it only works when the API is same-origin.
//
// The proxying itself is server/utils/rails-proxy.ts (what passes through and
// how). This middleware handles:
// - everything in `npm run dev` (Node);
// - in production, only SSR's in-process $fetch('/api/...') calls: browser
//   requests to these paths are proxied by server/worker-entry.ts before they
//   reach Nitro. SSR calls carry no visitor cookies or token.
export default defineEventHandler((event) => {
  if (!isRailsPath(event.path)) return

  const config = useRuntimeConfig(event)
  const request = toWebRequest(event)
  // X-Forwarded-Host / -Proto. In production the requests here are in-process
  // SSR calls with no real host (it would be "localhost"), so use the site's
  // public origin (required in production, see 00.require-site-url.ts).
  const frontend = new URL((!import.meta.dev && parseSiteUrl(config.public.siteUrl)) || request.url)
  // Rails' response comes back as a web Response; h3 sends status, headers
  // (each Set-Cookie separately) and body.
  return proxyToRails(request, config.railsUrl, {
    frontend,
    // In production only SSR calls get here: after 15 s the page renders the
    // "waking up" panel (503) instead of hanging. In dev this middleware also
    // serves the browser, and local Rails never sleeps.
    timeoutMs: import.meta.dev ? DEFAULT_PROXY_TIMEOUT_MS : SSR_PROXY_TIMEOUT_MS,
  })
})
