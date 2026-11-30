import { addNonceToNuxtScripts, contentSecurityPolicy, createNonce } from '../utils/content-security-policy'

// The full Content-Security-Policy for server-rendered pages, production
// only (server/utils/content-security-policy.ts explains the policy). It
// replaces the frame-ancestors-only baseline that routeRules sends
// (server/utils/security-headers.ts).
//
// Two hooks, because the nonce must go into the HTML and the header:
// - render:html (Nuxt): a new nonce on the <script> tags Nuxt writes itself;
// - render:response (Nitro): the header, on the real response.
// Both see the same event.context, which keys the nonce. Responses that
// never went through render:html (SSR redirects) keep the baseline.
//
// Not in development: Vite and Nuxt DevTools inject inline scripts and use
// eval and a WebSocket for hot reload. `npm run preview` (a production build)
// has the policy.
//
// Assumes SSR streaming is off (the Nuxt 4.7 default): when streaming,
// render:html runs after the head has been sent.
const nonces = new WeakMap<object, string>()

export default defineNitroPlugin((nitroApp) => {
  if (import.meta.dev) return

  nitroApp.hooks.hook('render:html', (html, { event }) => {
    const nonce = createNonce()
    addNonceToNuxtScripts(html, nonce)
    nonces.set(event.context, nonce)
  })

  nitroApp.hooks.hook('render:response', (response, { event }) => {
    const nonce = nonces.get(event.context)
    if (!nonce) return
    response.headers = { ...response.headers, 'content-security-policy-report-only': contentSecurityPolicy(nonce) }
  })
})
