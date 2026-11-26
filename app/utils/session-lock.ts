// Refresh tokens are single use with reuse detection: two requests carrying
// the same refresh cookie revoke the whole session. Every request that reads
// or replaces the cookie (refresh, login, signup, logout) therefore runs under
// one Web Lock shared by all tabs of this origin. The next tab's request
// starts only after the previous response has stored its new cookie, so it
// always sends the newest one.
//
// Without the Web Locks API (very old browsers) it just runs; single-flight
// within the tab still holds (stores/auth.ts).
const LOCK_NAME = 'devblog-auth-session'

export function withSessionLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request(LOCK_NAME, task)
  }
  return task()
}
