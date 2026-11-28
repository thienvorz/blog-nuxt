// The first part of a click on a button that needs login (the heart, the
// bookmark). Right after hydration auth may still be unknown: wait for it,
// and ignore further clicks meanwhile. Guests go to the login page (which
// brings them back). Resolves true when the action may run.
// Plain TypeScript, so it is unit tested; composables/useLoginFirst.ts wires
// it to the auth store and the router.
export interface LoginGateOptions {
  isKnown: () => boolean
  isLoggedIn: () => boolean
  // Resolves once auth is known.
  whenKnown: () => Promise<unknown>
  // Sends a guest to /login?redirect=<this page>.
  toLogin: () => unknown
}

export function createLoginGate({ isKnown, isLoggedIn, whenKnown, toLogin }: LoginGateOptions) {
  let waiting = false

  return async function pass(): Promise<boolean> {
    if (waiting) return false
    if (!isKnown()) {
      waiting = true
      try {
        await whenKnown()
      } finally {
        waiting = false
      }
    }
    if (!isLoggedIn()) {
      await toLogin()
      return false
    }
    return true
  }
}
