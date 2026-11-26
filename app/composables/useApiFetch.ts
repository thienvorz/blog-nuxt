import type { UseFetchOptions } from 'nuxt/app'

// useFetch through $api (plugins/api.ts): data is fetched during SSR and
// handed to the client in the payload, so pages are server-rendered.
//   const { data, error } = await useApiFetch<ArticlesResponse>('/articles', { query: { page } })
export function useApiFetch<T>(url: string | (() => string), options?: UseFetchOptions<T>) {
  return useFetch(url, {
    ...options,
    $fetch: useNuxtApp().$api as typeof $fetch,
  })
}
