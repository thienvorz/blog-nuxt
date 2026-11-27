// The Cloudflare Worker's entry point in production (nitro.entry in
// nuxt.config.ts, production builds only). It is Nitro's own cloudflare_module
// entry with one addition: /api/** and /rails/active_storage/** are proxied to
// Rails right here, before Nitro, and everything else goes to Nuxt as usual.
//
// Why: Nitro 2 runs every request through its Node.js emulation on Workers,
// which reads the whole request body into memory before the handler runs and
// collects the whole response body before sending it. That is fine for pages,
// but the proxy should stream: uploads (up to 5 MB) and images go through as
// they arrive, with Rails' status and headers. See DEPLOY.md.
//
// Kept in sync with node_modules/nitropack/dist/presets/cloudflare/runtime/cloudflare-module.mjs
// (static assets first, then Nitro; this app uses no WebSockets). createHandler
// is internal to Nitro: check this file when upgrading nitropack.
import '#nitro-internal-pollyfills'
import { isPublicAssetURL } from '#nitro-internal-virtual/public-assets'
import { createHandler } from 'nitropack/presets/cloudflare/runtime/_module-handler'
import { useRuntimeConfig } from 'nitropack/runtime'

import { proxyToRails } from './utils/rails-proxy'
import { isRailsPath } from './utils/rails-target'

interface WorkerEnv {
  ASSETS?: { fetch: (request: Request) => Promise<Response> }
  NUXT_RAILS_URL?: string
}

// Called by Nitro's handler for every request before Nitro itself; returning
// undefined lets Nitro render the page.
function beforeNitro(request: Request, env: WorkerEnv, _context: unknown, url: URL): Promise<Response> | undefined {
  // Files from .output/public (/_nuxt/*, favicon...), served by Workers
  // static assets without running Nuxt.
  if (env.ASSETS && isPublicAssetURL(url.pathname)) {
    return env.ASSETS.fetch(request)
  }
  if (isRailsPath(url.pathname)) {
    // NUXT_RAILS_URL (wrangler.jsonc "vars"), else the nuxt.config default.
    const railsUrl = env.NUXT_RAILS_URL || useRuntimeConfig().railsUrl
    return proxyToRails(request, railsUrl, { frontend: url })
  }
  return undefined
}

// createHandler's declared parameter types come from @cloudflare/workers-types,
// which this project doesn't install (it uses worker-configuration.d.ts), so
// they collapse to any[]; hence the widening cast.
export default createHandler({ fetch: beforeNitro as (...params: any[]) => Promise<Response> | undefined })
