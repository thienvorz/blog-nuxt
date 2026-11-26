<script setup lang="ts">
// Pagination whose page lives in the URL (?page=2&per_page=20, utils/pagination.ts),
// so reloads, the back button and shared links keep it, and crawlers can
// follow the page links. Used by the article list and the public profile.
const props = defineProps<{
  page: number
  perPage: number
  total: number
  // "articles": "1–10 of 42 articles"
  noun: string
  // Kept on every page link, e.g. the search: { q: 'rails' }.
  query?: Record<string, string>
}>()

const linkQuery = (page: number, perPage: number) => ({ ...props.query, ...pageQuery(page, perPage) })

const PAGE_SIZE_OPTIONS = ['5', '10', '20', '50']

// Prev/next, "…" jumps and the page-size select. (Number links navigate by
// themselves; the same navigation from here is then a no-op.)
function onChange(newPage: number, newPerPage: number) {
  // A new page size starts again from page 1.
  const target = newPerPage === props.perPage ? newPage : 1
  navigateTo({ query: linkQuery(target, newPerPage) })
}

function showTotal(total: number, range: [number, number]) {
  return `${range[0]}–${range[1]} of ${total} ${props.noun}`
}

// The page-size <a-select> inside a-pagination generates its element id
// differently on the server ("rc_select_TEST_OR_SSR") and in the browser
// ("rc_select_0"), a hydration mismatch. So SSR renders the pagination without
// it (the page links, which crawlers need, are unaffected) and it is added
// once mounted, as a normal update.
const showSizeChanger = ref(false)
onMounted(() => {
  showSizeChanger.value = true
})

// Scroll to the top when the page changes through the pagination links.
watch(
  () => props.page,
  () => {
    if (import.meta.client) window.scrollTo({ top: 0 })
  },
)
</script>

<template>
  <a-pagination
    v-if="total > 0"
    class="url-pagination"
    :current="page"
    :page-size="perPage"
    :total="total"
    :page-size-options="PAGE_SIZE_OPTIONS"
    :show-total="showTotal"
    :show-size-changer="showSizeChanger"
    @change="onChange"
  >
    <!-- Page numbers are real links (href), so crawlers can follow them and
         clicking navigates through the router. `custom`, because the
         router's "active" check ignores the query, so every page link would
         be marked aria-current="page". -->
    <template #itemRender="{ page: itemPage, type, originalElement }">
      <NuxtLink v-if="type === 'page'" v-slot="{ href, navigate }" :to="{ query: linkQuery(itemPage, perPage) }" custom>
        <a :href="href ?? undefined" :aria-current="itemPage === page ? 'page' : undefined" @click="navigate">{{ itemPage }}</a>
      </NuxtLink>
      <component :is="originalElement" v-else />
    </template>
  </a-pagination>
</template>

<style scoped>
.url-pagination {
  margin-top: 24px;
  text-align: right;
}
</style>
