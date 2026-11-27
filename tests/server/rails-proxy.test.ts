import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { WAKING_UP_MESSAGE } from '../../shared/utils/api-unavailable'
import {
  UNREACHABLE_MESSAGE,
  downstreamResponseHeaders,
  proxyToRails,
  upstreamRequestHeaders,
  withoutCookieDomain,
} from '../../server/utils/rails-proxy'

const RAILS = 'https://blog-api.onrender.com'
const FRONTEND = new URL('https://blog-nuxt.example.workers.dev/api/v1/articles')

// A fetch stand-in that records what the proxy sent.
function fakeFetch(response: () => Response) {
  const calls: { url: string; init: RequestInit & { duplex?: string } }[] = []
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    return response()
  })
  return { fn: fn as unknown as typeof fetch, calls }
}

describe('upstreamRequestHeaders', () => {
  const incoming = new Headers({
    host: 'blog-nuxt.example.workers.dev',
    cookie: 'refresh_token=abc',
    origin: 'https://blog-nuxt.example.workers.dev',
    authorization: 'Bearer t',
    accept: 'application/json',
    'content-type': 'multipart/form-data; boundary=x',
    'content-length': '123',
    'accept-encoding': 'gzip, br',
    connection: 'keep-alive',
    'cf-connecting-ip': '203.0.113.9',
    'cf-ray': 'abc-HKG',
    'cdn-loop': 'cloudflare',
    'x-forwarded-host': 'evil.example',
    'x-forwarded-proto': 'http',
    'x-real-ip': '203.0.113.9',
  })
  const headers = upstreamRequestHeaders(incoming, FRONTEND)

  it('passes Cookie, Origin, Authorization, Accept and Content-Type through unchanged', () => {
    expect(headers.get('cookie')).toBe('refresh_token=abc')
    expect(headers.get('origin')).toBe('https://blog-nuxt.example.workers.dev')
    expect(headers.get('authorization')).toBe('Bearer t')
    expect(headers.get('accept')).toBe('application/json')
    expect(headers.get('content-type')).toBe('multipart/form-data; boundary=x')
  })

  it('leaves Host to fetch (the Rails host) and drops hop-by-hop and edge headers', () => {
    for (const name of ['host', 'content-length', 'accept-encoding', 'connection', 'cf-connecting-ip', 'cf-ray', 'cdn-loop', 'x-real-ip']) {
      expect(headers.has(name), name).toBe(false)
    }
  })

  it('sets X-Forwarded-Host / -Proto from the frontend URL, replacing incoming ones', () => {
    expect(headers.get('x-forwarded-host')).toBe('blog-nuxt.example.workers.dev')
    expect(headers.get('x-forwarded-proto')).toBe('https')
  })

  it('keeps the port in X-Forwarded-Host', () => {
    const local = upstreamRequestHeaders(new Headers(), new URL('http://localhost:5173/api/v1/me'))
    expect(local.get('x-forwarded-host')).toBe('localhost:5173')
    expect(local.get('x-forwarded-proto')).toBe('http')
  })
})

describe('withoutCookieDomain', () => {
  it('removes a Domain attribute and keeps the rest', () => {
    expect(withoutCookieDomain('refresh_token=a; domain=.onrender.com; path=/api/v1/auth; secure; HttpOnly; SameSite=Strict')).toBe(
      'refresh_token=a; path=/api/v1/auth; secure; HttpOnly; SameSite=Strict',
    )
    expect(withoutCookieDomain('a=1; Path=/; Domain=x.com')).toBe('a=1; Path=/')
  })

  it('leaves a cookie without Domain unchanged (what Rails sends)', () => {
    const cookie = 'refresh_token=a; path=/api/v1/auth; expires=Sun, 27 Dec 2026 10:00:00 GMT; secure; httponly; samesite=strict'
    expect(withoutCookieDomain(cookie)).toBe(cookie)
  })
})

describe('downstreamResponseHeaders', () => {
  it('keeps every Set-Cookie as its own header, without Domain', () => {
    const upstream = new Headers()
    upstream.append('set-cookie', 'refresh_token=new; path=/api/v1/auth; expires=Sun, 27 Dec 2026 10:00:00 GMT; secure; httponly; samesite=strict')
    upstream.append('set-cookie', 'other=1; Domain=blog-api.onrender.com; Path=/')
    const cookies = downstreamResponseHeaders(upstream, RAILS).getSetCookie()
    expect(cookies).toEqual([
      'refresh_token=new; path=/api/v1/auth; expires=Sun, 27 Dec 2026 10:00:00 GMT; secure; httponly; samesite=strict',
      'other=1; Path=/',
    ])
  })

  it('keeps an image response’s Content-Type, Content-Length and Cache-Control', () => {
    const headers = downstreamResponseHeaders(
      new Headers({
        'content-type': 'image/webp',
        'content-length': '48213',
        'cache-control': 'max-age=3155695200, public, immutable',
        etag: '"abc"',
        'transfer-encoding': 'chunked',
      }),
      RAILS,
    )
    expect(headers.get('content-type')).toBe('image/webp')
    expect(headers.get('content-length')).toBe('48213')
    expect(headers.get('cache-control')).toBe('max-age=3155695200, public, immutable')
    expect(headers.get('etag')).toBe('"abc"')
    expect(headers.has('transfer-encoding')).toBe(false)
  })

  it('drops Content-Encoding and the compressed length (fetch has decoded the body)', () => {
    const headers = downstreamResponseHeaders(
      new Headers({ 'content-type': 'application/json', 'content-encoding': 'gzip', 'content-length': '200' }),
      RAILS,
    )
    expect(headers.has('content-encoding')).toBe(false)
    expect(headers.has('content-length')).toBe(false)
    expect(headers.get('content-type')).toBe('application/json')
  })

  it('makes a redirect to Rails’ own origin relative and leaves other hosts alone', () => {
    const toRails = downstreamResponseHeaders(new Headers({ location: `${RAILS}/rails/active_storage/x/y.png?a=1` }), RAILS)
    expect(toRails.get('location')).toBe('/rails/active_storage/x/y.png?a=1')

    const relative = downstreamResponseHeaders(new Headers({ location: '/api/v1/articles' }), RAILS)
    expect(relative.get('location')).toBe('/api/v1/articles')

    const storage = 'https://acc.r2.cloudflarestorage.com/bucket/key?X-Amz-Signature=s'
    expect(downstreamResponseHeaders(new Headers({ location: storage }), RAILS).get('location')).toBe(storage)
  })
})

describe('proxyToRails', () => {
  it('sends the request to the same path and query on Rails, without following redirects', async () => {
    const { fn, calls } = fakeFetch(() => Response.json({ articles: [] }))
    const response = await proxyToRails(
      new Request('https://front.example/api/v1/articles?page=2&q=da%20nang', { headers: { accept: 'application/json' } }),
      RAILS,
      { frontend: new URL('https://front.example/'), fetch: fn },
    )
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe(`${RAILS}/api/v1/articles?page=2&q=da%20nang`)
    expect(calls[0]!.init.method).toBe('GET')
    expect(calls[0]!.init.redirect).toBe('manual')
    expect(calls[0]!.init.body).toBeNull()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ articles: [] })
  })

  it('streams a request body through (no buffering)', async () => {
    const { fn, calls } = fakeFetch(() => new Response(null, { status: 201 }))
    const request = new Request('https://front.example/api/v1/articles', {
      method: 'POST',
      body: 'x'.repeat(10),
      headers: { 'content-type': 'multipart/form-data; boundary=b' },
    })
    await proxyToRails(request, RAILS, { frontend: new URL(request.url), fetch: fn })
    expect(calls[0]!.init.method).toBe('POST')
    expect(calls[0]!.init.body).toBeInstanceOf(ReadableStream)
    expect(calls[0]!.init.duplex).toBe('half')
  })

  it('returns Rails’ status and redirects as they are', async () => {
    const { fn } = fakeFetch(() => new Response(null, { status: 302, headers: { location: '/rails/active_storage/other.png' } }))
    const response = await proxyToRails(new Request('https://front.example/rails/active_storage/x.png'), RAILS, {
      frontend: new URL('https://front.example/'),
      fetch: fn,
    })
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/rails/active_storage/other.png')
  })

  it('answers 204 / 304 without a body', async () => {
    for (const status of [204, 304]) {
      const { fn } = fakeFetch(() => new Response(null, { status }))
      const response = await proxyToRails(new Request('https://front.example/api/v1/auth/logout', { method: 'DELETE' }), RAILS, {
        frontend: new URL('https://front.example/'),
        fetch: fn,
      })
      expect(response.status).toBe(status)
      expect(response.body).toBeNull()
    }
  })

  it('refuses a path that resolves outside the proxied prefixes, without calling Rails', async () => {
    const { fn, calls } = fakeFetch(() => new Response('should not happen'))
    // new Request() would normalize "/api/../up" itself, so build the URL from a raw string.
    const request = { url: 'https://front.example/api/%2e%2e/up', method: 'GET', headers: new Headers(), body: null } as unknown as Request
    const response = await proxyToRails(request, RAILS, { frontend: new URL('https://front.example/'), fetch: fn })
    expect(response.status).toBe(404)
    expect(calls).toHaveLength(0)
  })

  it('answers 502 in Rails’ error format when Rails is unreachable', async () => {
    const fn = vi.fn(async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await proxyToRails(new Request('https://front.example/api/v1/articles'), RAILS, {
      frontend: new URL('https://front.example/'),
      fetch: fn,
    })
    expect(response.status).toBe(502)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ errors: { base: [UNREACHABLE_MESSAGE] } })
  })

  it('answers 504 "waking up" when Rails sends no response headers in time', async () => {
    const fn = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    ) as unknown as typeof fetch
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await proxyToRails(new Request('https://front.example/api/v1/articles'), RAILS, {
      frontend: new URL('https://front.example/'),
      fetch: fn,
      timeoutMs: 20,
    })
    expect(response.status).toBe(504)
    expect(await response.json()).toEqual({ errors: { base: [WAKING_UP_MESSAGE] } })
  })

  it('answers 504 with Retry-After on a timeout', async () => {
    const fn = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    ) as unknown as typeof fetch
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await proxyToRails(new Request('https://front.example/api/v1/articles'), RAILS, {
      frontend: new URL('https://front.example/'),
      fetch: fn,
      timeoutMs: 5,
    })
    expect(response.headers.get('retry-after')).toBe('30')
  })

  it.each([
    ['an API call', '/api/v1/articles', 200],
    ['an image', '/rails/active_storage/representations/proxy/a/b/c.png', 200],
    ['a 503 loading page', '/api/v1/articles', 503],
  ])('turns an HTML page from Render (%s) into a 503 "waking up" error', async (_label, path, status) => {
    const { fn } = fakeFetch(
      () => new Response('<html>Service waking up…</html>', { status, headers: { 'content-type': 'text/html; charset=utf-8' } }),
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await proxyToRails(new Request(`https://front.example${path}`), RAILS, {
      frontend: new URL('https://front.example/'),
      fetch: fn,
    })
    expect(response.status).toBe(503)
    expect(response.headers.get('content-type')).toMatch(/^application\/json/)
    expect(response.headers.get('retry-after')).toBe('30')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ errors: { base: [WAKING_UP_MESSAGE] } })
  })

  it('limits only the wait for headers: a body slower than the timeout still arrives', async () => {
    let signal: AbortSignal | undefined
    const fn = vi.fn(async (_url: string, init: RequestInit) => {
      signal = init.signal ?? undefined
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          await new Promise((resolve) => setTimeout(resolve, 60))
          controller.enqueue(new TextEncoder().encode('late image bytes'))
          controller.close()
        },
      })
      return new Response(body, { headers: { 'content-type': 'image/png' } })
    }) as unknown as typeof fetch
    const response = await proxyToRails(new Request('https://front.example/rails/active_storage/a.png'), RAILS, {
      frontend: new URL('https://front.example/'),
      fetch: fn,
      timeoutMs: 20,
    })
    expect(await response.text()).toBe('late image bytes')
    expect(signal?.aborted).toBe(false)
  })
})

// End to end with Node's real fetch against a local HTTP server standing in for Rails.
describe('proxyToRails against a real HTTP server', () => {
  let server: Server
  let railsUrl: string
  let received: { headers: IncomingMessage['headers']; body: Buffer; url?: string; method?: string } | undefined

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        received = { headers: req.headers, body: Buffer.concat(chunks), url: req.url, method: req.method }
        if (req.url === '/api/v1/redirect') {
          res.writeHead(302, { location: `${railsUrl}/rails/active_storage/moved.png` }).end()
          return
        }
        res.setHeader('set-cookie', [
          'refresh_token=r1; path=/api/v1/auth; secure; HttpOnly; SameSite=Strict',
          'second=2; path=/',
        ])
        res.writeHead(201, { 'content-type': 'application/json' }).end('{"ok":true}')
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    railsUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it('passes a multipart upload byte for byte, with Rails’ Host and the forwarded headers', async () => {
    const form = new FormData()
    form.append('article[title]', 'Hello')
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2, 3, 255])
    form.append('article[cover_image]', new Blob([png], { type: 'image/png' }), 'cover.png')
    const original = new Request('http://localhost:5173/api/v1/articles', { method: 'POST', body: form })
    const expectedBody = Buffer.from(await original.clone().arrayBuffer())

    const response = await proxyToRails(original, railsUrl, { frontend: new URL(original.url) })

    expect(received!.method).toBe('POST')
    expect(received!.url).toBe('/api/v1/articles')
    expect(received!.headers.host).toBe(new URL(railsUrl).host)
    expect(received!.headers['x-forwarded-host']).toBe('localhost:5173')
    expect(received!.headers['x-forwarded-proto']).toBe('http')
    expect(received!.headers['content-type']).toBe(original.headers.get('content-type'))
    expect(received!.body.equals(expectedBody)).toBe(true)

    expect(response.status).toBe(201)
    expect(response.headers.getSetCookie()).toEqual([
      'refresh_token=r1; path=/api/v1/auth; secure; HttpOnly; SameSite=Strict',
      'second=2; path=/',
    ])
    expect(await response.json()).toEqual({ ok: true })
  })

  it('returns a redirect to Rails’ origin as a relative Location, not followed', async () => {
    const response = await proxyToRails(new Request('http://localhost:5173/api/v1/redirect'), railsUrl, {
      frontend: new URL('http://localhost:5173/'),
    })
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/rails/active_storage/moved.png')
  })
})
