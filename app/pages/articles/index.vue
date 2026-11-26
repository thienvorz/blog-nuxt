<script setup lang="ts">
import type { ArticlesResponse } from '~/types'

// The article list, server-rendered: GET /api/v1/articles?page=&per_page=
// The page lives in the URL (?page=2&per_page=20), so reloads, the back
// button and shared links keep it, and crawlers can follow the page links.
const route = useRoute()
const auth = useAuthStore()

const page = computed(() => pageParams(route.query).page)
const perPage = computed(() => pageParams(route.query).perPage)

const { data, error, status, refresh } = await useApiFetch<ArticlesResponse>('/articles', {
  query: { page, per_page: perPage },
})

if (error.value) useSsrStatus(error.value.statusCode ?? 502)

// Past the last page (e.g. ?page=99): go to the real last page. During SSR
// this is an HTTP redirect.
async function redirectPastLastPage() {
  const target = lastPageRedirect(data.value?.meta, page.value)
  if (target) await navigateTo({ query: pageQuery(target, perPage.value) }, { replace: true })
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

  <UrlPagination :page="page" :per-page="perPage" :total="totalCount" noun="articles" />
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
</style>
