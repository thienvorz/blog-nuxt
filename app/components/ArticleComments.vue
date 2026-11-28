<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { message } from 'ant-design-vue'

import type { Comment, CommentThread, CommentsResponse } from '~/types'

// The comments under an article: GET /api/v1/articles/:id/comments, newest
// first. Comments are plain text, never HTML.
//
// - The public comments are server-rendered (the server is a guest).
// - The article's author also sees non-public comments, so the list is
//   fetched again when the viewer turns out to be (or stops being) the author.
// - Logged-in users get the form; guests a "Log in to comment" link; while
//   auth is unknown (SSR, hydration) neither, so both sides render the same.
// - The article's author can delete comments (Popconfirm).
const props = defineProps<{ articleId: number; articleUserId: number }>()
// After a comment was posted or deleted here (also "already deleted": it was
// in the list), so the page can keep the article's comments_count in sync.
const emit = defineEmits<{ added: [comment: Comment]; deleted: [comment: Comment] }>()

const auth = useAuthStore()
const route = useRoute()
const { $api } = useNuxtApp()

// Not awaited: the article does not wait for its comments on the client.
// During SSR useFetch still waits (server prefetch), so they are in the HTML.
const { data, error, status, refresh } = useApiFetch<CommentsResponse>(() => `/articles/${props.articleId}/comments`)

const isArticleAuthor = computed(() => auth.isAuthor(props.articleUserId))
watch(isArticleAuthor, () => refresh())

const comments = computed(() => newestFirst(data.value?.comments ?? []))
const loadError = computed(() => (error.value ? toApiError(error.value).message : null))

function setComments(list: CommentThread[]) {
  data.value = { comments: list }
}

// New comment
const formRef = ref<FormInstance>()
const form = reactive({ body: '' })
const serverErrors = useServerErrors(form, ['body'] as const)
const rules: Record<string, Rule[]> = { body: [ruleFrom('Comment', validateCommentBody)] }
const posting = ref(false)
const canPost = computed(() => form.body.trim() !== '')

const themeVars = useThemeVars()

async function postComment() {
  posting.value = true
  serverErrors.reset()
  try {
    const comment = await $api<Comment>(`/articles/${props.articleId}/comments`, {
      method: 'POST',
      // commenter is left out: Rails uses the username.
      body: { comment: { body: form.body.trim(), status: 'public' } },
    })
    setComments(addComment(data.value?.comments ?? [], comment) ?? data.value?.comments ?? [])
    emit('added', comment)
    form.body = ''
    formRef.value?.clearValidate()
    message.success('Comment posted.')
  } catch (error) {
    serverErrors.set(error)
  } finally {
    posting.value = false
  }
}

// Delete (article author only)
const deletingId = ref<number | null>(null)

async function deleteComment(comment: Comment) {
  deletingId.value = comment.id
  const remove = () => {
    const list = data.value?.comments ?? []
    if (!list.some((c) => c.id === comment.id)) return
    setComments(list.filter((c) => c.id !== comment.id))
    emit('deleted', comment)
  }
  try {
    await $api(`/articles/${props.articleId}/comments/${comment.id}`, { method: 'DELETE' })
    remove()
    message.success('Comment deleted.')
  } catch (error) {
    const apiError = toApiError(error)
    if (apiError.status === 404) {
      remove()
      message.info('This comment was already deleted.')
    } else {
      message.error(apiError.message)
    }
  } finally {
    deletingId.value = null
  }
}
</script>

<template>
  <section id="comments" class="comments" :style="themeVars" aria-labelledby="comments-title">
    <h2 id="comments-title" class="comments-title">
      Comments<template v-if="comments.length > 0"> ({{ comments.length }})</template>
    </h2>

    <div v-if="auth.isLoggedIn && auth.user" class="comment-new">
      <UserAvatar :src="auth.user.avatar?.tiny" :name="auth.user.username" :size="32" />
      <a-form ref="formRef" name="new-comment" layout="vertical" :model="form" :rules="rules" class="comment-new-form" @finish="postComment">
        <a-alert
          v-if="serverErrors.form.length > 0"
          type="error"
          show-icon
          :message="serverErrors.form.join(' ')"
          class="comment-alert"
        />
        <a-form-item name="body" class="comment-new-item" v-bind="serverErrors.itemProps('body')">
          <a-textarea
            v-model:value="form.body"
            :auto-size="{ minRows: 2, maxRows: 10 }"
            placeholder="Write a comment…"
            aria-label="Your comment"
            :disabled="posting"
          />
        </a-form-item>
        <div class="comment-new-actions">
          <a-button type="primary" html-type="submit" :loading="posting" :disabled="!canPost">Post</a-button>
        </div>
      </a-form>
    </div>

    <a-alert v-else-if="auth.status === 'guest'" type="info" message="Log in to write a comment." class="comment-alert">
      <template #action>
        <LinkButton :to="loginLocation(route.fullPath)" size="small" type="primary">Log in</LinkButton>
      </template>
    </a-alert>

    <a-alert v-if="loadError" type="error" show-icon :message="`Comments could not be loaded: ${loadError}`" class="comment-alert">
      <template #action>
        <a-button size="small" @click="refresh()">Retry</a-button>
      </template>
    </a-alert>

    <a-list
      v-else
      :data-source="comments"
      :loading="status === 'pending' && !data"
      :locale="{ emptyText: 'No comments yet.' }"
      :split="false"
      class="comment-list"
    >
      <template #renderItem="{ item }">
        <a-list-item :key="item.id" class="comment">
          <UserAvatar :src="commentBy(item).avatarUrl" :name="commentBy(item).name" :size="32" class="comment-avatar" />
          <div class="comment-main">
            <div class="comment-meta">
              <NuxtLink v-if="commentBy(item).username" :to="profilePath(commentBy(item).username!)" class="comment-author">
                {{ commentBy(item).name }}
              </NuxtLink>
              <span v-else class="comment-author">{{ commentBy(item).name }}</span>
              <!-- Only the article's author is ever sent non-public comments. -->
              <StatusTag v-if="item.status !== 'public'" :status="item.status" class="comment-tag" />
              <span aria-hidden="true">·</span>
              <LocalTime :iso="item.created_at" class="comment-time" />
              <a-popconfirm
                v-if="isArticleAuthor"
                title="Delete this comment?"
                description="This cannot be undone."
                ok-text="Delete"
                :ok-button-props="{ danger: true, loading: deletingId === item.id }"
                placement="topRight"
                @confirm="deleteComment(item)"
              >
                <a-button type="link" size="small" danger :loading="deletingId === item.id" class="comment-delete">
                  Delete
                </a-button>
              </a-popconfirm>
            </div>
            <!-- Plain text: interpolation escapes it; line breaks kept by CSS. -->
            <p class="comment-body">{{ item.body }}</p>
          </div>
        </a-list-item>
      </template>
    </a-list>
  </section>
</template>

<style scoped>
.comments {
  margin-top: 40px;
}
.comments-title {
  margin: 0 0 var(--token-margin);
  color: var(--token-color-text);
  font-size: var(--token-font-size-title);
  font-weight: 700;
  line-height: 1.35;
}

/* New comment: avatar, a compact textarea, Post on the right. */
.comment-new {
  display: flex;
  align-items: flex-start;
  gap: var(--token-margin-sm);
  margin-bottom: var(--token-padding-lg);
}
.comment-new-form {
  flex: 1;
  min-width: 0;
}
.comment-new-item {
  margin-bottom: var(--token-margin-xs);
}
.comment-new-actions {
  display: flex;
  justify-content: flex-end;
}
.comment-alert {
  margin-bottom: var(--token-margin);
}

/* The list: avatar, "author · time", body; a thin line between comments. */
.comment-list :deep(.ant-list-item) {
  align-items: flex-start;
  justify-content: flex-start;
  gap: var(--token-margin-sm);
  padding: var(--token-margin) 0;
  border-top: 1px solid var(--token-color-border);
}
.comment-avatar {
  flex: none;
}
.comment-main {
  flex: 1;
  min-width: 0;
}
.comment-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--token-margin-xs);
  margin-bottom: var(--token-margin-xxs);
  color: var(--token-color-text-tertiary);
  font-size: var(--token-font-size-sm);
  line-height: 22px;
}
.comment-author {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  color: var(--token-color-text);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
a.comment-author:hover,
a.comment-author:focus-visible {
  color: var(--token-color-primary);
}
.comment-tag {
  margin: 0;
}
.comment-delete {
  height: auto;
  margin-inline-start: auto;
  padding: 0;
  font-size: inherit;
}
.comment-body {
  margin: 0;
  color: var(--token-color-text);
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
