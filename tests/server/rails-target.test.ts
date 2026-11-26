import { describe, expect, it } from 'vitest'

import { isRailsPath, railsTarget } from '../../server/utils/rails-target'

const RAILS = 'http://localhost:3000'

describe('isRailsPath', () => {
  it('matches the two proxied prefixes', () => {
    expect(isRailsPath('/api/v1/articles')).toBe(true)
    expect(isRailsPath('/rails/active_storage/representations/proxy/x/y/a.png')).toBe(true)
  })

  it('does not match app pages or look-alike paths', () => {
    expect(isRailsPath('/articles')).toBe(false)
    expect(isRailsPath('/api')).toBe(false)
    expect(isRailsPath('/apix/v1')).toBe(false)
    expect(isRailsPath('/rails/other')).toBe(false)
    expect(isRailsPath('/_nuxt/entry.js')).toBe(false)
  })
})

describe('railsTarget', () => {
  it('keeps the path and query string', () => {
    expect(railsTarget('/api/v1/articles?page=2&per_page=5', RAILS)).toBe(
      'http://localhost:3000/api/v1/articles?page=2&per_page=5',
    )
    expect(railsTarget('/api/v1/auth/refresh', RAILS)).toBe('http://localhost:3000/api/v1/auth/refresh')
  })

  it('uses only the origin of the Rails URL', () => {
    expect(railsTarget('/api/v1/me', 'https://rails.internal:8443/ignored/path/')).toBe(
      'https://rails.internal:8443/api/v1/me',
    )
  })

  it('returns null for paths that are not proxied', () => {
    expect(railsTarget('/articles/1', RAILS)).toBeNull()
  })

  it.each([
    '/api/../up',
    '/api/%2e%2e/up',
    '/api/%2E%2E/rails/conductor',
    '/api/v1/../../admin',
    '/rails/active_storage/../../up',
    '/api/..\\up',
  ])('refuses %s, which resolves outside the proxied prefixes', (path) => {
    expect(railsTarget(path, RAILS)).toBeNull()
  })

  it('cannot be pointed at another host', () => {
    // A path never changes the origin, even when it looks like a URL.
    expect(railsTarget('/api//evil.example/x', RAILS)).toBe('http://localhost:3000/api//evil.example/x')
  })

  it('throws on an invalid Rails URL', () => {
    expect(() => railsTarget('/api/v1/articles', 'not a url')).toThrow()
  })
})
