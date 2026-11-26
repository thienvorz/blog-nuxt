// $api: the one $fetch instance for the Rails API (/api/v1, same origin; the
// Nitro proxy forwards it to Rails). Use it through useApiFetch() in pages, or
// useNuxtApp().$api for actions.
//
// During SSR it calls the proxy in-process and sends no user credentials:
// the server renders as an anonymous visitor only.
//
// Step 3 adds the session here: the Bearer access token, and on a 401 one
// shared refresh (POST /auth/refresh) followed by a retry.
export default defineNuxtPlugin(() => {
  const api = $fetch.create({
    baseURL: '/api/v1',
    headers: { Accept: 'application/json' },
  })

  return { provide: { api } }
})
