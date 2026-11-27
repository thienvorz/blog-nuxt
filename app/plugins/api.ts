// $api: the one fetch function for the Rails API (/api/v1, same origin; the
// Nitro proxy forwards it to Rails). Use it through useApiFetch() in pages, or
// useNuxtApp().$api for actions:
//   await $api<Article>('/articles', { method: 'POST', body: formData })
//
// During SSR it calls the proxy in-process and sends no user credentials:
// the server renders as an anonymous visitor only (the store has no token
// there).
//
// In the browser it adds the access token as `Authorization: Bearer`. On a
// 401 it refreshes the session once (concurrent requests share the refresh)
// and retries. If the session cannot be refreshed it clears auth and sends
// the user to /login?redirect=<this page>.

// The same options as $fetch (method, query, body, headers...).
export type ApiOptions = NonNullable<Parameters<typeof $fetch>[1]>
export type ApiFetch = <T = unknown>(request: string, options?: ApiOptions) => Promise<T>

// The cookie endpoints answer 401 for wrong credentials or a dead session;
// refreshing would make no sense there (stores/auth.ts calls them directly).
const NO_RETRY = /^\/(login|signup|auth\/)/

function withToken(options: ApiOptions | undefined, token: string | null): ApiOptions {
  const headers = new Headers(options?.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  else headers.delete('Authorization')
  return { ...options, headers }
}

function statusOf(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status
}

export default defineNuxtPlugin((nuxtApp) => {
  const auth = useAuthStore()
  const raw = $fetch.create({
    baseURL: '/api/v1',
    headers: { Accept: 'application/json' },
    // ofetch retries a failed GET once, also on 502/503/504. Those mean Rails
    // didn't answer (Render waking up) after the proxy already waited 15 s
    // (SSR) or 60 s (browser); retrying would double that. The pages show
    // <ServerWaking>, which retries itself.
    retryStatusCodes: [408, 409, 425, 429, 500],
  })

  const api: ApiFetch = async <T>(request: string, options?: ApiOptions) => {
    const token = auth.getAccessToken()
    try {
      return await raw<T>(request, withToken(options, token))
    } catch (error) {
      if (import.meta.server || !token || statusOf(error) !== 401 || NO_RETRY.test(request)) throw error

      // Another request may have refreshed while this one was in flight.
      const current = auth.getAccessToken()
      if (current && current !== token) return raw<T>(request, withToken(options, current))

      if (await auth.refresh()) return raw<T>(request, withToken(options, auth.getAccessToken()))

      // The session is over (refresh() already made the user a guest).
      await nuxtApp.runWithContext(() => {
        const route = useRouter().currentRoute.value
        return navigateTo(loginLocation(route.fullPath))
      })
      throw error
    }
  }

  return { provide: { api } }
})
