import type { RouteLocationNormalized } from 'vue-router'
import { describe, expect, it } from 'vitest'

import { guardRedirect, routeGuardRedirect } from '../../app/utils/auth-guard'

function route(fullPath: string, middleware?: unknown): RouteLocationNormalized {
  const url = new URL(fullPath, 'http://x')
  return {
    fullPath,
    path: url.pathname,
    query: Object.fromEntries(url.searchParams),
    meta: middleware === undefined ? {} : { middleware },
  } as unknown as RouteLocationNormalized
}

describe('guardRedirect', () => {
  it("'auth' sends guests to the login page with the way back", () => {
    expect(guardRedirect('auth', route('/me?x=1'), false)).toEqual({ path: '/login', query: { redirect: '/me?x=1' } })
    expect(guardRedirect('auth', route('/me'), true)).toBeNull()
  })

  it("'guest' sends logged-in users to a safe ?redirect=", () => {
    expect(guardRedirect('guest', route('/login?redirect=/articles/3'), true)).toBe('/articles/3')
    expect(guardRedirect('guest', route('/login?redirect=//evil.com'), true)).toBe('/articles')
    expect(guardRedirect('guest', route('/signup'), true)).toBe('/articles')
    expect(guardRedirect('guest', route('/login'), false)).toBeNull()
  })
})

describe('routeGuardRedirect (after the session is restored)', () => {
  it('reads the guards from the page meta', () => {
    expect(routeGuardRedirect(route('/me', 'auth'), false)).toEqual({ path: '/login', query: { redirect: '/me' } })
    expect(routeGuardRedirect(route('/login', ['guest']), true)).toBe('/articles')
  })

  it('leaves pages without a guard alone', () => {
    expect(routeGuardRedirect(route('/articles'), false)).toBeNull()
    expect(routeGuardRedirect(route('/articles', [() => true]), true)).toBeNull()
  })
})
