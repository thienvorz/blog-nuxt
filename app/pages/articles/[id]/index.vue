<script setup lang="ts">
import { ArrowLeftOutlined, DeleteOutlined, EditOutlined, MoreOutlined } from '@ant-design/icons-vue'
import { message, Modal } from 'ant-design-vue'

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

// comments_count counts public comments and replies, not placeholders
// (countDelta in utils/comments.ts has the rules).
function adjustCommentsCount(change: 'added' | 'deleted', comment: Comment) {
  const a = article.value
  const delta = countDelta(change, comment)
  if (!a || delta === 0) return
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

const minutes = computed(() => (article.value ? readingMinutes(article.value.body) : 1))

const themeVars = useThemeVars()

// Edit and Delete, for the author only, in the "…" menu. auth.user is null
// during SSR and hydration, so the menu appears only after the session is known.
const canModify = computed(() => !!article.value && auth.isAuthor(article.value.user_id))

const { $api } = useNuxtApp()
const deleting = ref(false)

// The "…" menu: Edit is a link; Delete asks first. A modal, not a
// Popconfirm: the menu closes on click and would take a Popconfirm with it.
const moreOpen = ref(false)

function onMoreClick({ key }: { key: string | number }) {
  moreOpen.value = false
  if (key !== 'delete') return
  Modal.confirm({
    title: 'Delete this article?',
    content: 'Its comments are deleted too. This cannot be undone.',
    okText: 'Delete',
    okButtonProps: { danger: true },
    // Returning the promise keeps the OK button loading until it settles.
    onOk: () => deleteArticle(),
  })
}

// DELETE /api/v1/articles/:id (after the confirm), then to the list.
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

// "← Articles": back to the previous page of this app (keeps the list's page
// number), otherwise to the list. A real link to /articles before hydration.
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

  <article v-else-if="article" class="article" :style="themeVars">
    <a href="/articles" class="article-back" @click.prevent="goBack">
      <ArrowLeftOutlined aria-hidden="true" />
      Articles
    </a>

    <header class="article-header">
      <h1 class="article-title">
        {{ article.title }}
        <StatusTag v-if="article.status !== 'public'" :status="article.status" class="article-tag" />
      </h1>

      <div class="article-meta">
        <span class="article-author">
          <UserChip :username="article.author.username" :avatar-url="article.author.avatar?.tiny" :size="32" />
        </span>
        <!-- Each "·" stays with the item after it when the row wraps. -->
        <span class="article-meta-item"><span aria-hidden="true">·</span><LocalTime :iso="article.created_at" /></span>
        <span v-if="edited" class="article-meta-item">
          <span aria-hidden="true">·</span><span>edited <LocalTime :iso="article.updated_at" /></span>
        </span>
        <span class="article-meta-item"><span aria-hidden="true">·</span><span>{{ minutes }} min read</span></span>

        <a-dropdown v-if="canModify" v-model:open="moreOpen" :trigger="['click']" placement="bottomRight">
          <a-button type="text" class="article-more" aria-label="Article actions" :loading="deleting">
            <template #icon><MoreOutlined /></template>
          </a-button>
          <template #overlay>
            <a-menu @click="onMoreClick">
              <a-menu-item key="edit">
                <template #icon><EditOutlined /></template>
                <NuxtLink :to="`${articlePath(article)}/edit`">Edit</NuxtLink>
              </a-menu-item>
              <a-menu-item key="delete" danger :disabled="deleting">
                <template #icon><DeleteOutlined /></template>
                Delete
              </a-menu-item>
            </a-menu>
          </template>
        </a-dropdown>
      </div>
    </header>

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

    <MarkdownContent :source="article.body" />

    <!-- Heart · comments · bookmark, as on the cards. -->
    <div class="article-actions">
      <LikeButton :article="article" size="middle" />
      <CommentCount :count="article.comments_count" :to="`${articlePath(article)}#comments`" />
      <BookmarkButton :article="article" size="middle" />
    </div>

    <ArticleComments
      :key="article.id"
      :article-id="article.id"
      :article-user-id="article.user_id"
      @added="(comment) => adjustCommentsCount('added', comment)"
      @deleted="(comment) => adjustCommentsCount('deleted', comment)"
    />
  </article>
</template>

<style scoped>
/* One centered reading column; the comments share it. Tokens as in ArticleCard. */
.article {
  max-width: 720px;
  margin: 0 auto;
}

.article-back {
  display: inline-flex;
  align-items: center;
  gap: var(--token-margin-xxs);
  margin-bottom: var(--token-margin);
  color: var(--token-color-text-tertiary);
  font-size: var(--token-font-size-sm);
  transition: color var(--token-motion-duration) var(--token-motion-ease);
}
.article-back:hover,
.article-back:focus-visible {
  color: var(--token-color-primary);
}

.article-header {
  margin-bottom: var(--token-padding-lg);
}
.article-title {
  margin: 0 0 var(--token-margin);
  color: var(--token-color-text);
  font-size: 36px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}
.article-tag {
  margin-inline: var(--token-margin-xs) 0;
  vertical-align: middle;
}

.article-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--token-margin-xs);
  color: var(--token-color-text-tertiary);
  font-size: var(--token-font-size-sm);
  line-height: 32px;
}
.article-author {
  min-width: 0;
  max-width: 100%;
}
.article-meta-item {
  display: inline-flex;
  gap: var(--token-margin-xs);
  white-space: nowrap;
}
.article-author :deep(.user-chip) {
  color: var(--token-color-text);
  font-weight: 600;
}
.article-author :deep(.user-chip:hover) {
  color: var(--token-color-primary);
}
/* The "…" button at the end of the row. */
.article-more {
  margin-inline-start: auto;
  color: var(--token-color-text-tertiary);
}

.article-cover {
  display: block;
  max-width: 100%; /* never upscale a small image */
  height: auto;
  margin: 0 auto var(--token-padding-lg);
  border-radius: var(--token-radius-lg);
}
.article-alert {
  margin-bottom: var(--token-padding-lg);
}

.article-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--token-margin-xs);
  margin-top: 40px;
  padding: var(--token-margin-xs) 0;
  border-block: 1px solid var(--token-color-border);
}

@media (max-width: 767.98px) {
  .article-title {
    font-size: 28px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .article-back {
    transition: none;
  }
}
</style>
