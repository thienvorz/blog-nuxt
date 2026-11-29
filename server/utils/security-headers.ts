// Security headers for every response Nuxt itself serves: pages, error pages
// (routeRules '/**' in nuxt.config.ts). Tested in tests/server/security-headers.test.ts.
//
// Not covered, and not needed there: in production, /_nuxt/* and the other
// static files are served by Workers static assets, and /api/** and
// /rails/active_storage/** by the proxy (server/worker-entry.ts), both before
// Nitro runs. Rails sends its own security headers.
//
// - Framing: only by this site itself, never by another one (clickjacking:
//   a hidden frame over "Log out everywhere" or a like button). 'self'
//   rather than 'none' because Nuxt DevTools shows the app in a same-origin
//   iframe in development; no other origin can frame it either way.
//   X-Frame-Options for old browsers, frame-ancestors for current ones.
// - Content-Security-Policy here is only that frame-ancestors baseline.
//   Server-rendered pages replace it with the full policy.
// - nosniff: browsers trust Content-Type instead of guessing from the content.
// - Referrer-Policy: the browser default, made explicit. Pages opened with a
//   token in the URL send no Referer at all (composables/useLinkToken.ts).
// - Permissions-Policy: browser features the app never uses, off for the page
//   and anything it embeds.
export const FRAME_ANCESTORS = "frame-ancestors 'self'"

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'x-frame-options': 'SAMEORIGIN',
  'content-security-policy': FRAME_ANCESTORS,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
}
