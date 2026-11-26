// Pages that need login: definePageMeta({ middleware: 'auth' }).
// A guest goes to /login?redirect=<this page>. While auth is still unknown
// the page renders its placeholder; plugins/auth.client.ts redirects once the
// session is known (see utils/auth-guard.ts).
export default defineNuxtRouteMiddleware((to) => {
  const auth = useAuthStore()
  if (!auth.isKnown) return
  const target = guardRedirect('auth', to, auth.isLoggedIn)
  if (target) return navigateTo(target)
})
