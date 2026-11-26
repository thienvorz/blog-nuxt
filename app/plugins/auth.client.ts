// Decides the auth state on the client, only after hydration has finished, so
// the hydrated DOM matches the server's 'unknown' rendering (see stores/auth.ts).
//
// Step 1: no login yet, so every visitor becomes a guest. Step 3 replaces
// this with one POST /api/v1/auth/refresh.
export default defineNuxtPlugin((nuxtApp) => {
  const auth = useAuthStore()

  nuxtApp.hooks.hookOnce('app:suspense:resolve', () => {
    auth.setGuest()
  })
})
