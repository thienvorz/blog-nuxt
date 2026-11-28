<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'

import type { ArticlesResponse } from '~/types'

// The article list and the search results, server-rendered:
// GET /api/v1/articles?page=&per_page=&q=
// Page and query live in the URL (?q=rails&page=2&per_page=20), so reloads,
// the back button and shared links keep them, and crawlers can follow the
// page links. A q shorter than 2 characters is ignored (the normal list).
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const page = computed(() => pageParams(route.query).page)
const perPage = computed(() => pageParams(route.query).perPage)
const searchQuery = computed(() => routeSearchQuery(route.query))

// Stale responses: every change of the query gives useFetch a new key, and
// `data` always shows the entry of the current key, so a late response for
// an older query can't replace newer results. Within one key, a new request
// aborts the one in flight (Nuxt's dedupe: 'cancel', with an AbortSignal that
// $api passes on to the request).
const { data, error, status, refresh } = await useApiFetch<ArticlesResponse>('/articles', {
  query: { page, per_page: perPage, q: computed(() => searchQuery.value || undefined) },
})

// 503 + Retry-After while the API is waking up, else the API's status.
if (error.value) useSsrErrorStatus(error.value)

// Past the last page (e.g. ?page=99): go to the real last page. During SSR
// this is an HTTP redirect.
async function redirectPastLastPage() {
  const target = lastPageRedirect(data.value?.meta, page.value)
  if (target) await navigateTo({ query: articleListQuery(searchQuery.value, target, perPage.value) }, { replace: true })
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

// The search input. Typing updates the URL 300 ms after the last keystroke,
// with router.replace (one history entry per search, not per keystroke); the
// fetch above follows the URL. Fewer than 2 characters, or clearing it, shows
// the normal list.
const searchText = ref(normalizeSearchQuery(route.query.q))
// The q this page last put into the URL, to tell its own URL updates apart
// from navigation (header search, back button, "Clear search").
let ownQuery: string | null = null

async function applySearch(value: string) {
  const q = normalizeSearchQuery(value)
  const target = isSearchable(q) ? q : ''
  if (target === normalizeSearchQuery(route.query.q)) return
  ownQuery = target
  await router.replace({ query: searchInputQuery(route.query, target) })
}

watchDebounced(searchText, applySearch, { debounce: SEARCH_DEBOUNCE_MS })

// The URL changed from elsewhere: show its query in the input. (Not after our
// own replace: the user may already have typed further.)
watch(
  () => normalizeSearchQuery(route.query.q),
  (q) => {
    if (q === ownQuery) {
      ownQuery = null
      return
    }
    ownQuery = null
    searchText.value = q
  },
)

const articles = computed(() => data.value?.articles ?? [])
// Skeletons for another page or search, dimmed cards for the refetch on login/logout.
const listLoading = useListLoading(
  () => status.value === 'pending',
  () => JSON.stringify([page.value, perPage.value, searchQuery.value]),
)

// The hearts: one GET /me/article_states per page once the list has loaded (again
// after pagination, a new search, or the refetch on login/logout).
useArticleStates(() => (status.value === 'success' ? articles.value.map((article) => article.id) : null))
const totalCount = computed(() => data.value?.meta.total_count ?? 0)
const loadError = computed(() => (error.value ? toApiError(error.value).message : null))
// Rails didn't answer (Render waking up): the retrying panel instead of the list.
const unavailable = computed(() => !!error.value && isUnavailableStatus(toApiError(error.value).status))
// The results shown are for the query in the URL (not the previous one,
// which stays visible while the new request runs).
const resultsCurrent = computed(() => status.value !== 'pending')
const resultCount = computed(() => `${totalCount.value} ${totalCount.value === 1 ? 'article' : 'articles'} found`)
const clearLocation = computed(() => ({ query: articleListQuery('', 1, perPage.value) }))
const paginationQuery = computed(() => (searchQuery.value ? { q: searchQuery.value } : undefined))
const showEmptySearch = computed(
  () => !!searchQuery.value && resultsCurrent.value && !loadError.value && articles.value.length === 0,
)

usePageSeo(() => {
  const q = searchQuery.value
  if (q) {
    // Search results are not for search engines (noindex, and no canonical).
    return {
      title: `Search: ${q}`,
      description: `Articles on DevBlog matching “${q}”.`,
      path: `/articles?q=${encodeURIComponent(q)}`,
      noindex: true,
    }
  }
  return {
    title: page.value > 1 ? `Articles – page ${page.value}` : 'Articles',
    description:
      page.value > 1
        ? `Articles on DevBlog, page ${page.value}.`
        : 'The latest articles on DevBlog: programming, Ruby on Rails, JavaScript and more.',
    // Canonical: the page number only (per_page variants are the same list).
    path: page.value > 1 ? `/articles?page=${page.value}` : '/articles',
    noindex: !!error.value,
  }
})
</script>

<template>
  <div class="list-header">
    <div class="list-heading">
      <template v-if="searchQuery">
        <a-typography-title :level="2" class="list-title">Results for “{{ searchQuery }}”</a-typography-title>
        <a-typography-text type="secondary">
          <template v-if="loadError">Search failed</template>
          <template v-else-if="resultsCurrent">{{ resultCount }}</template>
          <template v-else>Searching…</template>
          <span aria-hidden="true"> · </span>
          <NuxtLink :to="clearLocation">Clear search</NuxtLink>
        </a-typography-text>
      </template>
      <template v-else>
        <a-typography-title :level="2" class="list-title">Articles</a-typography-title>
        <a-typography-text v-if="auth.isLoggedIn" type="secondary">
          Your private articles are included. Archived ones are not listed.
        </a-typography-text>
      </template>
    </div>
    <LinkButton v-if="auth.isLoggedIn" to="/articles/new" type="primary">New article</LinkButton>
  </div>

  <div role="search" class="list-search">
    <a-input-search
      v-model:value="searchText"
      placeholder="Search titles and articles"
      aria-label="Search articles"
      allow-clear
      :maxlength="200"
      @search="applySearch"
    />
  </div>

  <a-alert v-if="loadError && !unavailable" type="error" show-icon :message="loadError" class="list-error">
    <template #action>
      <a-button size="small" @click="refresh()">Retry</a-button>
    </template>
  </a-alert>

  <a-empty v-if="showEmptySearch" class="list-empty">
    <template #description>
      <p class="list-empty-title">No articles match “{{ searchQuery }}”.</p>
      <p>Check the spelling, try fewer words, or search for the start of a word.</p>
    </template>
    <LinkButton :to="clearLocation">Show all articles</LinkButton>
  </a-empty>

  <ServerWaking v-else-if="unavailable" :retrying="status === 'pending'" @retry="refresh()" />

  <ArticleCardList
    v-else
    :articles="articles"
    :loading="listLoading.replacing.value"
    :stale="listLoading.refreshing.value"
    :highlight="searchQuery"
    :empty-text="loadError ? 'Articles could not be loaded' : 'No articles yet'"
  />

  <UrlPagination :page="page" :per-page="perPage" :total="totalCount" :query="paginationQuery" noun="articles" />
</template>

<style scoped>
.list-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.list-heading {
  min-width: 0;
}
.list-title {
  margin-bottom: 0;
  overflow-wrap: anywhere;
}
.list-search {
  max-width: 480px;
  margin-bottom: 8px;
}
.list-error {
  margin: 16px 0;
}
.list-empty {
  margin: 48px 0;
}
.list-empty p {
  margin: 0;
}
.list-empty-title {
  color: rgba(0, 0, 0, 0.88);
  font-size: 16px;
}
</style>
