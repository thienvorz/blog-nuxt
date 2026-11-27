// The proxy to Rails for /api/** and /rails/active_storage/**, in plain web
// APIs (Request, Response, Headers, fetch). No h3/Nitro imports, so it runs
// unchanged in three places and is unit-tested (tests/server/rails-proxy.test.ts):
//
// - server/worker-entry.ts: production browser traffic, before Nitro (streams);
// - server/middleware/rails-proxy.ts: `npm run dev`, and SSR's in-process
//   $fetch('/api/...') calls in production;
// - Node and workerd alike (both have fetch with `redirect: 'manual'`).
//
// What it guarantees (Rails README "The Worker proxy"):
// - Host is Rails' own host (fetch derives it from the target URL; Render
//   routes by Host). The frontend's host and protocol go in X-Forwarded-Host
//   and X-Forwarded-Proto.
// - Method, body (streamed, multipart included), Cookie, Origin and
//   Authorization pass through unchanged.
// - Status, Content-Type, Cache-Control, Location and every Set-Cookie come
//   back unchanged, except that a Domain attribute is removed from cookies
//   (the refresh cookie must belong to this origin) and a redirect to Rails'
//   own origin is made relative (it must not send the browser to Render).
// - Redirects are returned to the browser, never followed here.
import { WAKING_UP_MESSAGE } from '../../shared/utils/api-unavailable'
import { railsTarget } from './rails-target'

export interface ProxyOptions {
  // The frontend origin the browser used, for X-Forwarded-Host / -Proto.
  frontend: URL
  // Give up waiting for Rails' response headers after this many ms (a
  // sleeping Render instance takes ~50 s to wake). The body is not limited.
  timeoutMs?: number
  // Injected in tests.
  fetch?: typeof fetch
}

// Browser requests (server/worker-entry.ts): long enough to wait out a
// Render free instance waking up (~50 s).
export const DEFAULT_PROXY_TIMEOUT_MS = 60_000
// Server-side rendering (server/middleware/rails-proxy.ts in production): the
// visitor stares at a blank tab meanwhile, so give up sooner and render the
// "waking up" panel, which retries from the browser (the instance keeps
// starting even though this request gave up).
export const SSR_PROXY_TIMEOUT_MS = 15_000
// Seconds for the Retry-After header of the "waking up" responses.
export const WAKING_UP_RETRY_AFTER = 30

// Hop-by-hop headers (RFC 9110 §7.6.1) belong to one connection, never forwarded.
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

// Request headers the runtime sets itself for the upstream request:
// - host: from the target URL;
// - accept-encoding: fetch negotiates compression and decodes for us;
// - content-length: derived from the body;
// - expect: "100-continue" is a connection-level handshake;
// - cdn-loop, cf-*, x-forwarded-*, x-real-ip: added by Cloudflare's edge in
//   front of this Worker. Render is behind Cloudflare too; forwarding them
//   would mix up two hops, and x-forwarded-* are re-set below from our own URL.
const DROPPED_REQUEST_HEADERS = new Set(['host', 'accept-encoding', 'content-length', 'expect', 'cdn-loop', 'x-real-ip'])
const DROPPED_REQUEST_PREFIXES = ['cf-', 'x-forwarded-']

// Statuses whose responses must not have a body (the Response constructor throws).
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304])

export function upstreamRequestHeaders(incoming: Headers, frontend: URL): Headers {
  const headers = new Headers()
  for (const [name, value] of incoming) {
    if (HOP_BY_HOP.has(name) || DROPPED_REQUEST_HEADERS.has(name)) continue
    if (DROPPED_REQUEST_PREFIXES.some((prefix) => name.startsWith(prefix))) continue
    headers.append(name, value)
  }
  headers.set('x-forwarded-host', frontend.host)
  headers.set('x-forwarded-proto', frontend.protocol.replace(/:$/, ''))
  return headers
}

// Removes any Domain attribute, so the cookie is host-only on this origin.
// Rails sets none today; this keeps it that way if a proxy or config adds one.
export function withoutCookieDomain(setCookie: string): string {
  return setCookie.replace(/;\s*domain=[^;]*/gi, '')
}

export function downstreamResponseHeaders(upstream: Headers, railsOrigin: string): Headers {
  const headers = new Headers()
  // fetch has already decoded a compressed body, so the encoding and the
  // compressed length no longer describe it. Uncompressed responses (images)
  // keep their Content-Length.
  const decoded = upstream.has('content-encoding')
  for (const [name, value] of upstream) {
    if (HOP_BY_HOP.has(name) || name === 'set-cookie') continue
    if (decoded && (name === 'content-encoding' || name === 'content-length')) continue
    headers.append(name, value)
  }
  // Each Set-Cookie stays a separate header (never joined with commas).
  for (const cookie of upstream.getSetCookie()) headers.append('set-cookie', withoutCookieDomain(cookie))

  const location = headers.get('location')
  if (location) headers.set('location', relativeToRails(location, railsOrigin))
  return headers
}

// "https://blog-api.onrender.com/rails/x?y" → "/rails/x?y". Rails builds
// absolute URLs from X-Forwarded-Host, so this only matters if that header is
// lost on the way. Other hosts (e.g. a signed storage URL) are left alone.
function relativeToRails(location: string, railsOrigin: string): string {
  try {
    const url = new URL(location, railsOrigin)
    return url.origin === railsOrigin ? url.pathname + url.search + url.hash : location
  } catch {
    return location
  }
}

// Errors in Rails' own format, so the UI shows them like any API error.
function errorResponse(status: number, message: string, extraHeaders: Record<string, string> = {}): Response {
  return Response.json(
    { errors: { base: [message] } },
    { status, headers: { 'cache-control': 'no-store', ...extraHeaders } },
  )
}

function wakingUpResponse(status: 503 | 504): Response {
  return errorResponse(status, WAKING_UP_MESSAGE, { 'retry-after': String(WAKING_UP_RETRY_AFTER) })
}

// Rails (API-only, JSON and images) never answers with HTML. An HTML response
// comes from Render itself: "Render displays a loading page to connecting
// browsers while a service is spinning up" (render.com/docs/free), possibly
// with a 200. Passing it on would hand $api an HTML page instead of JSON, and
// could put it under an image URL that browsers cache for a year.
function isRenderPage(upstream: Response): boolean {
  return /^text\/html\b/i.test(upstream.headers.get('content-type') ?? '')
}

export const UNREACHABLE_MESSAGE = 'The API server is not reachable. Please try again later.'

export async function proxyToRails(request: Request, railsUrl: string, options: ProxyOptions): Promise<Response> {
  const incoming = new URL(request.url)
  const target = railsTarget(incoming.pathname + incoming.search, railsUrl)
  if (!target) return errorResponse(404, 'Not Found')

  const railsOrigin = new URL(railsUrl).origin
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD' && request.body !== null
  const controller = new AbortController()
  const timeoutMs = options.timeoutMs ?? DEFAULT_PROXY_TIMEOUT_MS
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let upstream: Response
  try {
    upstream = await (options.fetch ?? fetch)(target, {
      method: request.method,
      headers: upstreamRequestHeaders(request.headers, options.frontend),
      // The request body is streamed to Rails, not buffered here.
      body: hasBody ? request.body : null,
      redirect: 'manual',
      signal: controller.signal,
      // Required by Node's fetch for a streamed body; ignored by workerd.
      ...(hasBody ? { duplex: 'half' } : {}),
    } as RequestInit)
  } catch (error) {
    const timedOut = controller.signal.aborted
    console.error(
      `[rails-proxy] ${request.method} ${incoming.pathname} ${timedOut ? `timed out after ${timeoutMs} ms` : 'failed'}:`,
      timedOut ? '' : error,
    )
    // A timeout almost always means Render is still starting the instance.
    return timedOut ? wakingUpResponse(504) : errorResponse(502, UNREACHABLE_MESSAGE)
  } finally {
    // Only the wait for the response headers is limited; streaming the body is not.
    clearTimeout(timer)
  }

  if (isRenderPage(upstream)) {
    console.error(`[rails-proxy] ${request.method} ${incoming.pathname}: HTML from upstream (${upstream.status}), Render is probably waking up`)
    await upstream.body?.cancel()
    return wakingUpResponse(503)
  }

  // The response body is streamed back as it arrives.
  return new Response(NULL_BODY_STATUSES.has(upstream.status) ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: downstreamResponseHeaders(upstream.headers, railsOrigin),
  })
}
