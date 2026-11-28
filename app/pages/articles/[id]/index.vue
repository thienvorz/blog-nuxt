<script setup lang="ts">
import { DeleteOutlined, EditOutlined } from '@ant-design/icons-vue'
import { message } from 'ant-design-vue'

import type { Article, Comment } from '~/types'

// One article, server-rendered with SEO tags: GET /api/v1/articles/:id
// The URL is /articles/<path_param> ("4-nuxt-and-vuejs"). A param without a
// valid leading id (/articles/abc, /articles/05) is the 404 page, with no
// API call.
definePageMeta({
  validate: (route) => articleIdFromParam(route.params.id) !== null,
  // One page instance per article: the redirect below (/articles/4 →
  // /articles/4-slug) keeps the page, so the article isn't fetched again.
  key: (route) => `article-${articleIdFromParam(route.params.id)}`,
})

const route = useRoute()
const auth = useAuthStore()
// validate guarantees a valid id. API calls always use it, never the slug.
const id = computed(() => articleIdFromParam(route.params.id) ?? 0)

const { data: article, error, status, refresh } = await useApiFetch<Article>(() => `/articles/${id.value}`)

// One URL per article: old /articles/4 links and stale slugs (the title
// changed) go to /articles/<path_param>, a 301 during SSR, with the query and
// hash kept. Only once the article has loaded (never for a 404/503), and
// again after a client refetch (a private article that 404'd during SSR).
async function toCanonicalUrl() {
  const target = articleRedirectPath(route.params.id, article.value, route.query, route.hash)
  if (target) await navigateTo(target, { redirectCode: 301, replace: true })
}
await toCanonicalUrl()
watch([article, () => route.params.id], toCanonicalUrl)

const notFound = computed(() => error.value?.statusCode === 404)
// Rails didn't answer (Render waking up): the retrying panel, not an error.
const unavailable = computed(() => !!error.value && isUnavailableStatus(toApiError(error.value).status))
const loadError = computed(() => (error.value && !notFound.value ? toApiError(error.value).message : null))

// Real HTTP status for crawlers: 404 for a missing (or someone else's
// private) article, 503 + Retry-After while the API is waking up.
if (error.value) useSsrErrorStatus(error.value)

// The server renders as a guest, so a private article answers 404 there even
// for its author. Once the client knows the user (and on login/logout), fetch
// again when the result may depend on who is asking: after an error, or for a
// non-public article.
watch(
  () => auth.user?.id,
  () => {
    if (error.value || (article.value && article.value.status !== 'public')) refresh()
  },
)

// The heart and the bookmark: GET /me/article_states for this article once the user is known.
useArticleStates(() => (article.value ? [article.value.id] : null))

// comments_count counts public comments only. New comments are always posted
// as public; a deleted one counts only if it was public.
function adjustCommentsCount(comment: Comment, delta: 1 | -1) {
  const a = article.value
  if (!a || comment.status !== 'public') return
  article.value = { ...a, comments_count: Math.max(0, a.comments_count + delta) }
}

// Hide the cover if its image cannot be served, instead of a broken image.
const coverFailed = ref(false)
watch(id, () => {
  coverFailed.value = false
})

// "edited" only for a later change: saving a new article's cover image
// touches updated_at a few milliseconds after created_at.
const EDIT_TOLERANCE_MS = 60_000
const edited = computed(() => {
  const a = article.value
  return !!a && Date.parse(a.updated_at) - Date.parse(a.created_at) > EDIT_TOLERANCE_MS
})

usePageSeo(() => {
  const a = article.value
  if (!a) {
    return {
      title: notFound.value ? 'Article not found' : 'Error',
      path: `/articles/${id.value}`,
      noindex: true,
    }
  }
  return {
    title: a.title,
    description: markdownExcerpt(a.body) || `An article by ${a.author.username} on DevBlog.`,
    path: articlePath(a),
    image: a.cover_image?.detail,
    imageAlt: `Cover image for ${a.title}`,
    type: 'article',
    // Private and archived articles are only ever shown to their author.
    noindex: a.status !== 'public',
    article: { publishedTime: a.created_at, modifiedTime: a.updated_at, author: a.author.username },
  }
})

// Edit and Delete, for the author only. auth.user is null during SSR and
// hydration, so the buttons appear only after the session is known.
const canModify = computed(() => !!article.value && auth.isAuthor(article.value.user_id))

const { $api } = useNuxtApp()
const deleting = ref(false)

// DELETE /api/v1/articles/:id (after the Popconfirm), then to the list.
async function deleteArticle() {
  if (!article.value || deleting.value) return
  deleting.value = true
  try {
    await $api(`/articles/${article.value.id}`, { method: 'DELETE' })
    message.success('Article deleted.')
    await navigateTo('/articles', { replace: true })
  } catch (error) {
    const apiError = toApiError(error)
    if (apiError.status === 404) {
      message.info('This article was already deleted.')
      await navigateTo('/articles', { replace: true })
    } else {
      message.error(apiError.message)
    }
  } finally {
    deleting.value = false
  }
}

// Back to the previous page of this app (keeps the list's page number),
// otherwise to the list.
function goBack() {
  if (window.history.state?.back) useRouter().back()
  else navigateTo('/articles')
}
</script>

<template>
  <a-skeleton v-if="status === 'pending' && !article && !error" active />

  <a-result
    v-else-if="notFound"
    status="404"
    title="Article not found"
    sub-title="It does not exist, or it is private and you are not its author."
  >
    <template #extra>
      <LinkButton to="/articles" type="primary">Back to articles</LinkButton>
    </template>
  </a-result>

  <ServerWaking v-else-if="unavailable" :retrying="status === 'pending'" @retry="refresh()" />

  <a-result v-else-if="loadError" status="error" title="Could not load the article" :sub-title="loadError">
    <template #extra>
      <a-button type="primary" @click="refresh()">Retry</a-button>
    </template>
  </a-result>

  <article v-else-if="article">
    <a-page-header :title="article.title" class="article-header" @back="goBack">
      <template v-if="article.status !== 'public'" #tags>
        <StatusTag :status="article.status" />
      </template>

      <template v-if="canModify" #extra>
        <LinkButton :to="`${articlePath(article)}/edit`">
          <template #icon><EditOutlined /></template>
          Edit
        </LinkButton>
        <a-popconfirm
          title="Delete this article?"
          description="Its comments are deleted too. This cannot be undone."
          ok-text="Delete"
          :ok-button-props="{ danger: true, loading: deleting }"
          placement="bottomRight"
          @confirm="deleteArticle"
        >
          <a-button danger :loading="deleting">
            <template #icon><DeleteOutlined /></template>
            Delete
          </a-button>
        </a-popconfirm>
      </template>

      <a-typography-text type="secondary" class="article-byline">
        <UserChip :username="article.author.username" :avatar-url="article.author.avatar?.tiny" :size="32" />
        <span aria-hidden="true">·</span>
        <LocalTime :iso="article.created_at" />
        <template v-if="edited">
          <span aria-hidden="true">·</span>
          <span>edited <LocalTime :iso="article.updated_at" /></span>
        </template>
      </a-typography-text>
    </a-page-header>

    <!-- The "detail" variant fits within 1600×900 and is never cropped. -->
    <img
      v-if="article.cover_image && !coverFailed"
      :src="article.cover_image.detail"
      :alt="`Cover image for ${article.title}`"
      class="article-cover"
      @error="coverFailed = true"
    />

    <a-alert
      v-if="article.status === 'archived'"
      type="info"
      show-icon
      message="This article is archived, so it does not appear in the article list."
      class="article-alert"
    />

    <a-card>
      <MarkdownContent :source="article.body" />
    </a-card>

    <div class="article-stats">
      <LikeButton :article="article" size="middle" />
      <CommentCount :count="article.comments_count" :to="`${articlePath(article)}#comments`" />
      <BookmarkButton :article="article" size="middle" class="article-bookmark" />
    </div>

    <ArticleComments
      :key="article.id"
      :article-id="article.id"
      :article-user-id="article.user_id"
      @added="(comment) => adjustCommentsCount(comment, 1)"
      @deleted="(comment) => adjustCommentsCount(comment, -1)"
    />
  </article>
</template>

<style scoped>
.article-header {
  padding: 0 0 16px;
}
.article-header :deep(.ant-page-header-heading-title) {
  white-space: normal; /* long titles wrap instead of being cut off */
}
.article-byline {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.article-cover {
  display: block;
  max-width: 100%; /* never upscale a small image */
  height: auto;
  margin: 0 auto 16px;
  border-radius: 8px;
}
.article-stats {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
/* Apart from the heart and the comments, at the right end. */
.article-bookmark {
  margin-inline-start: auto;
}
.article-alert {
  margin-bottom: 16px;
}
</style>
