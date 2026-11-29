import { describe, expect, it } from 'vitest'

import {
  addNonceToNuxtScripts,
  addScriptNonce,
  contentSecurityPolicy,
  createNonce,
} from '../../server/utils/content-security-policy'

function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy.split(';').map((part) => {
      const [name, ...values] = part.trim().split(/\s+/)
      return [name!, values]
    }),
  )
}

describe('contentSecurityPolicy', () => {
  const policy = directives(contentSecurityPolicy('abc123=='))

  it("allows only our own scripts and this response's nonce", () => {
    expect(policy.get('script-src')).toEqual(["'self'", "'nonce-abc123=='"])
  })

  it('never allows inline or eval scripts', () => {
    for (const values of policy.values()) {
      if (values === policy.get('style-src')) continue
      expect(values).not.toContain("'unsafe-inline'")
      expect(values).not.toContain("'unsafe-eval'")
    }
    expect(policy.get('default-src')).toEqual(["'self'"])
  })

  it('allows inline styles for Ant Design, without a nonce that would cancel them', () => {
    expect(policy.get('style-src')).toEqual(["'self'", "'unsafe-inline'"])
  })

  it('allows https images (Markdown) and data:/blob: previews, no http', () => {
    expect(policy.get('img-src')).toEqual(["'self'", 'https:', 'data:', 'blob:'])
  })

  it('blocks plugins, <base>, cross-site form posts and framing by other sites', () => {
    expect(policy.get('object-src')).toEqual(["'none'"])
    expect(policy.get('base-uri')).toEqual(["'none'"])
    expect(policy.get('form-action')).toEqual(["'self'"])
    expect(policy.get('frame-ancestors')).toEqual(["'self'"])
  })
})

describe('createNonce', () => {
  it('is 128 random bits in base64, different every time', () => {
    const nonces = new Set(Array.from({ length: 50 }, createNonce))
    expect(nonces.size).toBe(50)
    for (const nonce of nonces) {
      expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/)
      expect(atob(nonce)).toHaveLength(16)
    }
  })
})

describe('addScriptNonce', () => {
  it('adds the nonce to every script tag, whatever its type or case', () => {
    const html =
      '<script type="importmap">{}</script><script type="module" src="/_nuxt/a.js"></script>' +
      '<script>window.__NUXT__={}</script><SCRIPT>x</SCRIPT>'
    expect(addScriptNonce(html, 'n')).toBe(
      '<script nonce="n" type="importmap">{}</script><script nonce="n" type="module" src="/_nuxt/a.js"></script>' +
        '<script nonce="n">window.__NUXT__={}</script><SCRIPT nonce="n">x</SCRIPT>',
    )
  })

  it('leaves other tags and escaped text alone', () => {
    const html = '<noscript>x</noscript><scripts></scripts>&lt;script&gt;<title>a &lt;script</title>'
    expect(addScriptNonce(html, 'n')).toBe(html)
  })
})

describe('addNonceToNuxtScripts', () => {
  it("marks Nuxt's own scripts in head and bodyAppend, never the app markup", () => {
    const html = {
      head: ['<script type="importmap">{}</script>'],
      bodyPrepend: ['<script>teleported</script>'],
      body: ['<div id="__nuxt"><script>injected</script></div>'],
      bodyAppend: ['<script>window.__NUXT__={}</script>'],
    }
    addNonceToNuxtScripts(html, 'n')
    expect(html.head).toEqual(['<script nonce="n" type="importmap">{}</script>'])
    expect(html.bodyAppend).toEqual(['<script nonce="n">window.__NUXT__={}</script>'])
    expect(html.body).toEqual(['<div id="__nuxt"><script>injected</script></div>'])
    expect(html.bodyPrepend).toEqual(['<script>teleported</script>'])
  })
})
