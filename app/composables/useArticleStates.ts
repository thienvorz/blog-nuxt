import type { MaybeRefOrGetter } from 'vue'

// Fills in the hearts and bookmark icons of a page: one GET
// /me/article_states with the ids of the articles shown, once auth is known
// on the client, and again after pagination, a new search, or login/logout
// (utils/article-states.ts). Pass null while the page's articles are loading, e.g.
//   useArticleStates(() => (status.value === 'success' ? articles.value.map((a) => a.id) : null))
// Nothing runs during SSR: the server renders every icon as "off".
export function useArticleStates(ids: MaybeRefOrGetter<readonly number[] | null>) {
  if (import.meta.server) return
  const auth = useAuthStore()
  const states = useArticleStatesStore()
  watchArticleStates(states, () => (auth.isLoggedIn ? (auth.user?.id ?? null) : null), ids)
}
