// Restores the session on the client: one POST /api/v1/auth/refresh with the
// httpOnly cookie, started only after hydration has finished, so the hydrated
// DOM matches the server's 'unknown' rendering (see stores/auth.ts).
//
// Then the page guards run for the page the user is on: the route middleware
// could not decide while auth was unknown (utils/auth-guard.ts).
export default defineNuxtPlugin((nuxtApp) => {
  const auth = useAuthStore()
  const router = useRouter()

  nuxtApp.hooks.hookOnce('app:suspense:resolve', async () => {
    await auth.refresh()
    const target = routeGuardRedirect(router.currentRoute.value, auth.isLoggedIn)
    if (target) await nuxtApp.runWithContext(() => navigateTo(target, { replace: true }))
  })
})
