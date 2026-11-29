import { FRAME_ANCESTORS } from './security-headers'

// The Content-Security-Policy of server-rendered pages, set by
// server/plugins/content-security-policy.ts in production. Plain functions
// without h3/Nitro imports, tested in tests/server/content-security-policy.test.ts.
//
// Why: the Markdown sanitizer (app/utils/markdown.ts) is the main defence
// against XSS. If anything ever got past it, a script on this origin could
// POST /api/v1/auth/refresh (same origin, so the refresh cookie goes along)
// and take over the account. The policy makes injected scripts inert:
//
// - script-src: only our own files (/_nuxt/*) and the inline scripts Nuxt
//   writes itself (the import map and window.__NUXT__ config), which carry
//   this response's nonce. No 'unsafe-inline', so injected <script> tags and
//   event handler attributes (onerror=...) don't run; no 'unsafe-eval'
//   (nothing in the bundle uses eval or new Function).
// - style-src 'unsafe-inline': Ant Design's CSS-in-JS injects <style>
//   elements at runtime, and components set style="" attributes. A nonce in
//   style-src would make browsers ignore 'unsafe-inline', so there is none.
// - img-src https: Markdown articles may show images from any https host;
//   http images are upgraded by the browser before this check. data: and
//   blob: for the avatar and cover previews of a picked file.
// - object-src 'none', base-uri 'none', form-action 'self': no plugins, no
//   <base> pointing scripts elsewhere, no forms posting to another site.
// - connect-src, font-src, frame-src... fall back to default-src 'self'.
//
// Only for pages that are never cached: the nonce is per response.
export function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    FRAME_ANCESTORS,
  ].join('; ')
}

// 128 random bits, base64. Web Crypto: the same in Workers and Node.
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes))
}

// Adds the nonce to every <script> tag in a piece of HTML Nuxt generated
// itself. Never call this on the app's markup (htmlContext.body): it would
// also bless a <script> that user content managed to inject.
export function addScriptNonce(html: string, nonce: string): string {
  return html.replace(/<script\b/gi, (tag) => `${tag} nonce="${nonce}"`)
}

// The parts of Nuxt's render:html context that hold Nuxt's own tags: `head`
// (import map, entry script, meta tags) and `bodyAppend` (the payload and
// the window.__NUXT__ config script). `body` and `bodyPrepend` (the rendered
// app and its teleports) are left alone.
export interface NuxtScriptChunks {
  head: string[]
  bodyAppend: string[]
}

export function addNonceToNuxtScripts(html: NuxtScriptChunks, nonce: string): void {
  html.head = html.head.map((chunk) => addScriptNonce(chunk, nonce))
  html.bodyAppend = html.bodyAppend.map((chunk) => addScriptNonce(chunk, nonce))
}
