// Login and signup: definePageMeta({ middleware: 'guest' }).
// A logged-in user goes to the ?redirect= target (or the article list)
// instead. While auth is unknown the form is shown; plugins/auth.client.ts
// redirects if the session turns out to exist (see utils/auth-guard.ts).
export default defineNuxtRouteMiddleware((to) => {
  const auth = useAuthStore()
  if (!auth.isKnown) return
  const target = guardRedirect('guest', to, auth.isLoggedIn)
  if (target) return navigateTo(target, { replace: true })
})
