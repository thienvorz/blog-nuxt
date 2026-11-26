import type { RouteLocationNormalized, RouteLocationRaw } from 'vue-router'

import { loginLocation, safeRedirect } from './redirect'

// The page guards, shared by middleware/auth.ts, middleware/guest.ts and the
// check in plugins/auth.client.ts once the session is known:
//   definePageMeta({ middleware: 'auth' })   pages that need login
//   definePageMeta({ middleware: 'guest' })  login/signup: not when logged in
//
// The middleware cannot decide while auth is 'unknown' (SSR, hydration, the
// refresh at app start in flight), so it lets the page through. The page
// shows a placeholder until auth is known, and the plugin runs this check as
// soon as it is.
export type GuardName = 'auth' | 'guest'

function guardsOf(route: RouteLocationNormalized): GuardName[] {
  const middleware = route.meta.middleware
  const list = Array.isArray(middleware) ? middleware : [middleware]
  return list.filter((entry): entry is GuardName => entry === 'auth' || entry === 'guest')
}

// Where the route must send the user instead, or null to stay.
export function guardRedirect(guard: GuardName, route: RouteLocationNormalized, isLoggedIn: boolean): RouteLocationRaw | null {
  if (guard === 'auth' && !isLoggedIn) return loginLocation(route.fullPath)
  if (guard === 'guest' && isLoggedIn) return safeRedirect(route.query.redirect)
  return null
}

export function routeGuardRedirect(route: RouteLocationNormalized, isLoggedIn: boolean): RouteLocationRaw | null {
  for (const guard of guardsOf(route)) {
    const target = guardRedirect(guard, route, isLoggedIn)
    if (target) return target
  }
  return null
}
