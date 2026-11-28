import { until } from '@vueuse/core'

// For buttons that need login (LikeButton, BookmarkButton):
//   const loginFirst = useLoginFirst()
//   async function onClick() { if (await loginFirst()) await doIt() }
// Waits for auth if it is still unknown (a click right after hydration);
// guests go to /login?redirect=<this page>. See utils/login-gate.ts.
export function useLoginFirst() {
  const auth = useAuthStore()
  const route = useRoute()
  return createLoginGate({
    isKnown: () => auth.isKnown,
    isLoggedIn: () => auth.isLoggedIn,
    whenKnown: () => until(() => auth.isKnown).toBe(true),
    toLogin: () => navigateTo(loginLocation(route.fullPath)),
  })
}
