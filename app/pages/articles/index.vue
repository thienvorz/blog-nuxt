<script setup lang="ts">
import type { ArticlesResponse } from '~/types'

// The article list, server-rendered: GET /api/v1/articles?page=&per_page=
// The page lives in the URL (?page=2&per_page=20), so reloads, the back
// button and shared links keep it, and crawlers can follow the page links.
const DEFAULT_PER_PAGE = 10
const MAX_PER_PAGE = 100 // Paginatable::MAX_PER_PAGE
const PAGE_SIZE_OPTIONS = ['5', '10', '20', '50']

const route = useRoute()
const auth = useAuthStore()

function positiveInt(value: unknown, fallback: number): number {
  const number = typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isInteger(number) && number > 0 ? number : fallback
}
const page = computed(() => positiveInt(route.query.page, 1))
const perPage = computed(() => Math.min(positiveInt(route.query.per_page, DEFAULT_PER_PAGE), MAX_PER_PAGE))

// Defaults are left out of the URL to keep it short.
function pageQuery(newPage: number, newPerPage = perPage.value) {
  return {
    ...(newPage > 1 ? { page: String(newPage) } : {}),
    ...(newPerPage !== DEFAULT_PER_PAGE ? { per_page: String(newPerPage) } : {}),
  }
}

const { data, error, status, refresh } = await useApiFetch<ArticlesResponse>('/articles', {
  query: { page, per_page: perPage },
})

if (error.value) useSsrStatus(error.value.statusCode ?? 502)

// Past the last page (e.g. ?page=99): go to the real last page. During SSR
// this is an HTTP redirect.
async function redirectPastLastPage() {
  const meta = data.value?.meta
  if (meta && meta.total_count > 0 && page.value > meta.total_pages) {
    await navigateTo({ query: pageQuery(meta.total_pages) }, { replace: true })
  }
}
await redirectPastLastPage()
watch(data, redirectPastLastPage)

// Which articles you see depends on who you are (your own private articles
// are listed too), and the server always renders as a guest. So reload once
// the client knows the user, and on login/logout. Not on token refreshes:
// this watches the user's id, not the token.
watch(
  () => auth.user?.id,
  () => refresh(),
)

const articles = computed(() => data.value?.articles ?? [])
const totalCount = computed(() => data.value?.meta.total_count ?? 0)
const loadError = computed(() => (error.value ? toApiError(error.value).message : null))

usePageSeo(() => ({
  title: page.value > 1 ? `Articles – page ${page.value}` : 'Articles',
  description:
    page.value > 1
      ? `Articles on DevBlog, page ${page.value}.`
      : 'The latest articles on DevBlog: programming, Ruby on Rails, JavaScript and more.',
  // Canonical: the page number only (per_page variants are the same list).
  path: page.value > 1 ? `/articles?page=${page.value}` : '/articles',
  noindex: !!error.value,
}))

// Prev/next, "…" jumps and the page-size select. (Number links navigate by
// themselves; the same navigation from here is then a no-op.)
function onChange(newPage: number, newPerPage: number) {
  // A new page size starts again from page 1.
  const target = newPerPage === perPage.value ? newPage : 1
  navigateTo({ query: pageQuery(target, newPerPage) })
}

function showTotal(total: number, range: [number, number]) {
  return `${range[0]}–${range[1]} of ${total} articles`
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
watch(page, () => {
  if (import.meta.client) window.scrollTo({ top: 0 })
})
</script>

<template>
  <div class="list-header">
    <div>
      <a-typography-title :level="2" class="list-title">Articles</a-typography-title>
      <a-typography-text v-if="auth.isLoggedIn" type="secondary">
        Your private articles are included. Archived ones are not listed.
      </a-typography-text>
    </div>
    <LinkButton v-if="auth.isLoggedIn" to="/articles/new" type="primary">New article</LinkButton>
  </div>

  <a-alert v-if="loadError" type="error" show-icon :message="loadError" class="list-error">
    <template #action>
      <a-button size="small" @click="refresh()">Retry</a-button>
    </template>
  </a-alert>

  <a-list
    item-layout="vertical"
    :loading="status === 'pending'"
    :data-source="articles"
    :locale="{ emptyText: loadError ? 'Articles could not be loaded' : 'No articles yet' }"
  >
    <template #renderItem="{ item }">
      <ArticleListItem :key="item.id" :article="item" />
    </template>
  </a-list>

  <a-pagination
    v-if="totalCount > 0"
    class="list-pagination"
    :current="page"
    :page-size="perPage"
    :total="totalCount"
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
      <NuxtLink v-if="type === 'page'" v-slot="{ href, navigate }" :to="{ query: pageQuery(itemPage) }" custom>
        <a :href="href ?? undefined" :aria-current="itemPage === page ? 'page' : undefined" @click="navigate">{{ itemPage }}</a>
      </NuxtLink>
      <component :is="originalElement" v-else />
    </template>
  </a-pagination>
</template>

<style scoped>
.list-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
}
.list-title {
  margin-bottom: 0;
}
.list-error {
  margin: 16px 0;
}
.list-pagination {
  margin-top: 24px;
  text-align: right;
}
</style>
