<script setup lang="ts">
import { message } from 'ant-design-vue'

import type { ApiError } from '~/utils/api-errors'
import type { Article } from '~/types'

// Edit an article: GET then PATCH /api/v1/articles/:id
// (components/ArticleForm.vue). Needs login, and only the author may edit:
// anyone else gets a 403 panel (the API would answer 403 on save anyway).
//
// The article is loaded on the client only, once the user is known: the
// server renders as a guest, and a private article would be a 404 there.
// The URL is /articles/<path_param>/edit; only the leading id counts. No
// redirect to the current slug here: the page is noindex and behind login.
definePageMeta({
  middleware: 'auth',
  validate: (route) => articleIdFromParam(route.params.id) !== null,
})

const route = useRoute()
const auth = useAuthStore()
const { $api } = useNuxtApp()
// validate guarantees a valid id. API calls always use it, never the slug.
const id = computed(() => articleIdFromParam(route.params.id) ?? 0)

usePageSeo(() => ({ title: 'Edit article', path: `/articles/${id.value}/edit`, noindex: true }))

const article = ref<Article | null>(null)
const loadError = ref<ApiError | null>(null)
const loading = ref(false)

async function load() {
  loading.value = true
  loadError.value = null
  try {
    article.value = await $api<Article>(`/articles/${id.value}`)
  } catch (error) {
    article.value = null
    loadError.value = toApiError(error)
  } finally {
    loading.value = false
  }
}

// Runs on the client once logged in (never during SSR: no user there), and
// again if the user changes.
watch(
  [() => auth.user?.id, id],
  ([userId]) => {
    if (userId) load()
  },
  { immediate: true },
)

const notFound = computed(() => loadError.value?.status === 404)
const forbidden = computed(() => article.value !== null && !auth.isAuthor(article.value.user_id))

async function onSaved(saved: Article) {
  message.success('Changes saved.')
  await navigateTo(`/articles/${saved.id}`, { replace: true })
}
</script>

<template>
  <a-result
    v-if="notFound"
    status="404"
    title="Article not found"
    sub-title="It does not exist, or it is private and you are not its author."
  >
    <template #extra>
      <LinkButton to="/articles" type="primary">Back to articles</LinkButton>
    </template>
  </a-result>

  <a-result v-else-if="loadError" status="error" title="Could not load the article" :sub-title="loadError.message">
    <template #extra>
      <a-button type="primary" @click="load()">Retry</a-button>
    </template>
  </a-result>

  <a-result
    v-else-if="forbidden && article"
    status="403"
    title="You can't edit this article"
    sub-title="Only its author can edit it."
  >
    <template #extra>
      <LinkButton :to="`/articles/${article.id}`" type="primary">Back to the article</LinkButton>
    </template>
  </a-result>

  <template v-else-if="auth.isLoggedIn && article && !loading">
    <a-typography-title :level="2">Edit article</a-typography-title>
    <ArticleForm :key="article.id" :article="article" @saved="onSaved" />
  </template>

  <!-- Auth unknown (SSR, hydration), or the article is loading. -->
  <template v-else>
    <a-typography-title :level="2">Edit article</a-typography-title>
    <a-card>
      <a-skeleton active :paragraph="{ rows: 8 }" />
    </a-card>
  </template>
</template>
