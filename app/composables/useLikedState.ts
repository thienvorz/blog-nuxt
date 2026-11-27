import type { MaybeRefOrGetter } from 'vue'

// Fills in the hearts of a page: one GET /me/likes with the ids of the
// articles shown, once auth is known on the client, and again after
// pagination, a new search, or login/logout (utils/article-likes.ts).
// Pass null while the page's articles are loading, e.g.
//   useLikedState(() => (status.value === 'success' ? articles.value.map((a) => a.id) : null))
// Nothing runs during SSR: the server renders every heart as "not liked".
export function useLikedState(ids: MaybeRefOrGetter<readonly number[] | null>) {
  if (import.meta.server) return
  const auth = useAuthStore()
  const likes = useLikesStore()
  watchLikedState(likes, () => (auth.isLoggedIn ? (auth.user?.id ?? null) : null), ids)
}
