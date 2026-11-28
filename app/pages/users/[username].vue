<script setup lang="ts">
import type { UserProfileResponse } from '~/types'

// A user's public profile, server-rendered with SEO tags:
// GET /api/v1/users/:username?page=&per_page= (case-insensitive). Avatar,
// username, join date and their public articles, paginated in the URL like
// the article list. Never shows private data (the API sends no email here),
// and only public articles, even on your own profile.
const route = useRoute()
const auth = useAuthStore()

const username = computed(() => String(route.params.username))
const page = computed(() => pageParams(route.query).page)
const perPage = computed(() => pageParams(route.query).perPage)

const { data, error, status, refresh } = await useApiFetch<UserProfileResponse>(
  () => `/users/${encodeURIComponent(username.value)}`,
  { query: { page, per_page: perPage } },
)

const notFound = computed(() => error.value?.statusCode === 404)
const loadError = computed(() => (error.value && !notFound.value ? toApiError(error.value).message : null))

// Rails didn't answer (Render waking up): the retrying panel, not an error.
const unavailable = computed(() => !!error.value && isUnavailableStatus(toApiError(error.value).status))
// 404, or 503 + Retry-After while the API is waking up.
if (error.value) useSsrErrorStatus(error.value)

// One URL per profile: /users/ALICE → /users/alice (301 during SSR), and past
// the last page → the last page.
async function normalizeUrl() {
  const response = data.value
  if (!response) return
  const target = lastPageRedirect(response.meta, page.value)
  if (response.user.username !== username.value || target) {
    await navigateTo(
      { path: profilePath(response.user.username), query: pageQuery(target ?? page.value, perPage.value) },
      { replace: true, redirectCode: 301 },
    )
  }
}
await normalizeUrl()
watch(data, normalizeUrl)

const user = computed(() => data.value?.user ?? null)
const articles = computed(() => data.value?.articles ?? [])
// Skeletons for another page, dimmed cards for a refetch of the same one.
const listLoading = useListLoading(
  () => status.value === 'pending',
  () => JSON.stringify([username.value, page.value, perPage.value]),
)

// The hearts: one GET /me/article_states per page of articles.
useArticleStates(() => (status.value === 'success' ? articles.value.map((article) => article.id) : null))
const totalCount = computed(() => data.value?.meta.total_count ?? 0)

// Your own profile: a link to edit it. auth.user is null during SSR and
// hydration, so this appears only once the session is known.
const isMe = computed(() => !!user.value && auth.user?.id === user.value.id)

usePageSeo(() => {
  const u = user.value
  if (!u) {
    return {
      title: notFound.value ? 'User not found' : 'Error',
      path: profilePath(username.value),
      noindex: true,
    }
  }
  const count = data.value?.meta.total_count ?? 0
  return {
    title: page.value > 1 ? `${u.username} – page ${page.value}` : u.username,
    description: `${u.username} on DevBlog: ${count} public ${count === 1 ? 'article' : 'articles'}. Joined ${formatMonth(u.created_at)}.`,
    path: page.value > 1 ? `${profilePath(u.username)}?page=${page.value}` : profilePath(u.username),
    image: u.avatar?.thumb,
    imageAlt: `${u.username}'s avatar`,
    type: 'profile',
  }
})
</script>

<template>
  <a-skeleton v-if="status === 'pending' && !data && !error" avatar active />

  <a-result v-else-if="notFound" status="404" title="User not found" :sub-title="`There is no user called ${username}.`">
    <template #extra>
      <LinkButton to="/articles" type="primary">Back to articles</LinkButton>
    </template>
  </a-result>

  <ServerWaking v-else-if="unavailable" :retrying="status === 'pending'" @retry="refresh()" />

  <a-result v-else-if="loadError" status="error" title="Could not load the profile" :sub-title="loadError">
    <template #extra>
      <a-button type="primary" @click="refresh()">Retry</a-button>
    </template>
  </a-result>

  <template v-else-if="user">
    <a-card class="profile-card">
      <div class="profile">
        <UserAvatar :src="user.avatar?.thumb" :name="user.username" :size="96" />
        <div class="profile-info">
          <a-typography-title :level="2" class="profile-name">{{ user.username }}</a-typography-title>
          <a-typography-text type="secondary">
            Joined <time :datetime="user.created_at">{{ formatMonth(user.created_at) }}</time>
            · {{ totalCount }} public {{ totalCount === 1 ? 'article' : 'articles' }}
          </a-typography-text>
        </div>
        <LinkButton v-if="isMe" to="/me">Edit profile</LinkButton>
      </div>
    </a-card>

    <a-typography-title :level="3">Articles</a-typography-title>
    <ArticleCardList
      :articles="articles"
      :loading="listLoading.replacing.value"
      :stale="listLoading.refreshing.value"
      :empty-text="`${user.username} has no public articles yet.`"
      :heading-level="4"
      hide-author
    />

    <UrlPagination :page="page" :per-page="perPage" :total="totalCount" noun="articles" />
  </template>
</template>

<style scoped>
.profile-card {
  margin-bottom: 24px;
}
.profile {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 24px;
}
.profile-info {
  flex: 1;
  min-width: 200px;
}
.profile-name {
  margin-bottom: 4px !important;
  overflow-wrap: anywhere;
}
</style>
