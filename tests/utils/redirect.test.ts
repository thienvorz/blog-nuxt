import { describe, expect, it } from 'vitest'

import { DEFAULT_REDIRECT, loginLocation, safeRedirect } from '../../app/utils/redirect'

describe('safeRedirect', () => {
  it.each([
    ['/articles/8', '/articles/8'],
    ['/articles?page=2', '/articles?page=2'],
    ['/me#avatar', '/me#avatar'],
    ['/', '/'],
    ['/users/alice', '/users/alice'],
  ])('keeps the path %s', (value, expected) => {
    expect(safeRedirect(value)).toBe(expected)
  })

  it('takes the first value of a repeated ?redirect=', () => {
    expect(safeRedirect(['/me', '//evil.com'])).toBe('/me')
  })

  it.each([
    undefined,
    null,
    '',
    42,
    'articles/8',
    'https://evil.com',
    'http://localhost:5173/me',
    '//evil.com',
    '//evil.com/articles',
    '/\\evil.com',
    '\\\\evil.com',
    '/\t/evil.com',
    '/\n/evil.com',
    'javascript:alert(1)',
    ' /me',
  ])('rejects %j', (value) => {
    expect(safeRedirect(value)).toBe(DEFAULT_REDIRECT)
  })

  it.each(['/login', '/signup', '/login/', '/LOGIN', '/login?redirect=/me', '/signup#x'])(
    'does not send back to the auth page %s',
    (value) => {
      expect(safeRedirect(value)).toBe(DEFAULT_REDIRECT)
    },
  )

  it('normalizes dot segments without leaving the site', () => {
    expect(safeRedirect('/articles/../me')).toBe('/me')
    expect(safeRedirect('/../../login')).toBe(DEFAULT_REDIRECT)
  })

  // Dot segments are resolved after the origin check: "/..//evil.com" parses
  // to the path "//evil.com" on our own base, which a browser reads as a
  // protocol-relative URL to evil.com.
  it.each([
    '/..//evil.com',
    '/.//evil.com',
    '/a/..//evil.com',
    '/../../..//evil.com/articles?x=1#y',
    '/%2e%2e//evil.com',
    '/./\\evil.com',
    '/../\\evil.com',
    '/..\\\\evil.com',
    '/.\t/\\evil.com',
  ])('rejects %j, which resolves to another host', (value) => {
    expect(safeRedirect(value)).toBe(DEFAULT_REDIRECT)
  })

  it('keeps a double slash later in the path', () => {
    expect(safeRedirect('/articles//8')).toBe('/articles//8')
  })
})

describe('loginLocation', () => {
  it('puts the page to come back to in ?redirect=', () => {
    expect(loginLocation('/me?tab=1')).toEqual({ path: '/login', query: { redirect: '/me?tab=1' } })
  })
})
