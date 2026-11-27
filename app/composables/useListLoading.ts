// Tells a list's two kinds of loading apart (for <ArticleCardList>):
// - replacing: a different list is loading (another page, a new search).
//   Nuxt keeps showing the previous key's data meanwhile, which is the wrong
//   list, so show skeletons instead.
// - refreshing: the same list is loading again (the refetch on login/logout).
//   Keep the cards (dimmed): skeletons would flash after every hydration.
// `key` identifies the list (e.g. page, per_page and query).
export function useListLoading(pending: () => boolean, key: () => string) {
  // The list whose data is shown: SSR always renders the current one.
  const shownKey = ref(key())
  // After rendering, so a key change is seen together with the request it
  // starts (a cached key loads without pending and becomes shown at once).
  watch(
    [pending, key],
    ([isPending, current]) => {
      if (!isPending) shownKey.value = current
    },
    { flush: 'post' },
  )
  return {
    replacing: computed(() => pending() && shownKey.value !== key()),
    refreshing: computed(() => pending() && shownKey.value === key()),
  }
}
