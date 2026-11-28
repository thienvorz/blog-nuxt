<script setup lang="ts">
import type { ApiError } from '~/utils/api-errors'
import type { BookmarksResponse } from '~/types'

// The signed-in user's saved articles ("save for later"):
// GET /api/v1/me/bookmarks?page=&per_page=, most recently saved first, paginated
// in the URL like the profile list. Needs login.
//
// The server renders as a guest, so SSR and hydration show skeleton cards; the
// list is fetched on the client once the user is known, and again for another
// page or user. A late response for an older page is dropped.
//
// Removing a bookmark here keeps the card, dimmed, with "Removed from saved ·
// Undo" (ArticleCard), until the next load: the list doesn't jump and a
// misclick is undone in one click. Undo saves it again as a new bookmark (it
// moves to the top next time). The next load leaves it out; if that leaves the
// page past the end, it goes to the last page, and with nothing left the empty
// state shows.
definePageMeta({ middleware: 'auth' })

usePageSeo(() => ({ title: 'Saved articles', path: '/me/bookmarks', noindex: true }))

const route = useRoute()
const auth = useAuthStore()
const states = useArticleStatesStore()
const { $api } = useNuxtApp()

const page = computed(() => pageParams(route.query).page)
const perPage = computed(() => pageParams(route.query).perPage)

const data = shallowRef<BookmarksResponse | null>(null)
const loadError = ref<ApiError | null>(null)
const loading = ref(false)
const latest = createLatestRequest()

async function load() {
  const user = auth.user?.id
  if (!user) return
  loading.value = true
  loadError.value = null
  // Icons clicked while the list loads keep their state (seed below).
  const since = states.stamp()
  const query = { page: page.value, per_page: perPage.value }
  const result = await latest.run((signal) => $api<BookmarksResponse>('/me/bookmarks', { query, signal }))
  if (result.status === 'stale') return
  if (result.status === 'error') {
    loadError.value = toApiError(result.error)
    loading.value = false
    return
  }
  const response = result.value
  // Past the last page (e.g. after removing the last articles of a page): the
  // last page instead. That navigation loads again.
  const target = lastPageRedirect(response.meta, page.value)
  if (target) {
    await navigateTo({ query: pageQuery(target, perPage.value) }, { replace: true })
    return
  }
  // The list was fetched as the user, so it carries the icons' state: no
  // GET /me/article_states for it.
  states.seed(
    user,
    since,
    response.articles.map((article) => ({ id: article.id, liked: article.liked_by_me, bookmarked: true })),
  )
  data.value = response
  loading.value = false
}

// On the client once logged in (never during SSR: no user there), and again
// for another page or user. Logout leaves the page (middleware) and shows the
// skeleton meanwhile.
watch(
  [() => auth.user?.id, page, perPage],
  ([userId]) => {
    if (userId) {
      load()
    } else {
      latest.cancel()
      data.value = null
      loadError.value = null
      loading.value = false
    }
  },
  { immediate: true },
)

const articles = computed(() => data.value?.articles ?? [])
const totalCount = computed(() => data.value?.meta.total_count ?? 0)
// Skeletons for another page, dimmed cards for a reload of the same one.
const listLoading = useListLoading(
  () => loading.value,
  () => JSON.stringify([page.value, perPage.value]),
)
// Seeded with the list; for useArticleStates these ids are already loaded, and
// logout clears the icons.
useArticleStates(() => (data.value && !loading.value ? articles.value.map((article) => article.id) : null))

// Cards removed on this page (still shown, see above) no longer count.
const removedCount = computed(() => articles.value.filter((article) => !states.bookmarkView(article).bookmarked).length)
const savedCount = computed(() => Math.max(0, totalCount.value - removedCount.value))
const countLabel = computed(() => `${savedCount.value} saved ${savedCount.value === 1 ? 'article' : 'articles'}`)

const unavailable = computed(() => !!loadError.value && isUnavailableStatus(loadError.value.status))
const isEmpty = computed(() => !!data.value && !loading.value && totalCount.value === 0)
</script>

<template>
  <div class="saved-header">
    <a-typography-title :level="2" class="saved-title">Saved articles</a-typography-title>
    <a-typography-text v-if="auth.isLoggedIn && data && !isEmpty" type="secondary">{{ countLabel }}</a-typography-text>
  </div>

  <template v-if="auth.isLoggedIn">
    <ServerWaking v-if="unavailable" :retrying="loading" @retry="load()" />

    <a-alert v-else-if="loadError" type="error" show-icon :message="loadError.message" class="saved-error">
      <template #action>
        <a-button size="small" :loading="loading" @click="load()">Retry</a-button>
      </template>
    </a-alert>

    <a-empty v-else-if="isEmpty" class="saved-empty">
      <template #description>
        <p class="saved-empty-title">No saved articles yet</p>
        <p>Use the bookmark icon on any article to save it for later.</p>
      </template>
      <LinkButton to="/articles" type="primary">Browse articles</LinkButton>
    </a-empty>

    <template v-else>
      <ArticleCardList
        :articles="articles"
        :loading="listLoading.replacing.value"
        :stale="listLoading.refreshing.value"
        saved-list
      />
      <UrlPagination :page="page" :per-page="perPage" :total="totalCount" noun="saved articles" />
    </template>
  </template>

  <!-- Auth unknown (SSR, hydration, session being restored). -->
  <ArticleCardList v-else :articles="[]" loading />
</template>

<style scoped>
.saved-header {
  margin-bottom: 16px;
}
.saved-title {
  margin-bottom: 0;
}
.saved-error {
  margin: 16px 0;
}
.saved-empty {
  margin: 48px 0;
}
.saved-empty p {
  margin: 0;
}
.saved-empty-title {
  color: rgba(0, 0, 0, 0.88);
  font-size: 16px;
}
</style>
