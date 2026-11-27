<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { message } from 'ant-design-vue'

import type { Comment, CommentsResponse } from '~/types'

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

function setComments(list: Comment[]) {
  data.value = { comments: list }
}

// New comment
const formRef = ref<FormInstance>()
const form = reactive({ body: '' })
const serverErrors = useServerErrors(form, ['body'] as const)
const rules: Record<string, Rule[]> = { body: [ruleFrom('Comment', validateCommentBody)] }
const posting = ref(false)

async function postComment() {
  posting.value = true
  serverErrors.reset()
  try {
    const comment = await $api<Comment>(`/articles/${props.articleId}/comments`, {
      method: 'POST',
      // commenter is left out: Rails uses the username.
      body: { comment: { body: form.body.trim(), status: 'public' } },
    })
    setComments([...(data.value?.comments ?? []), comment])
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
  <section id="comments" class="comments" aria-labelledby="comments-title">
    <a-typography-title id="comments-title" :level="3">
      Comments<template v-if="comments.length > 0"> ({{ comments.length }})</template>
    </a-typography-title>

    <a-card v-if="auth.isLoggedIn && auth.user" size="small" class="comment-new">
      <div class="comment-new-row">
        <UserAvatar :src="auth.user.avatar?.tiny" :name="auth.user.username" :size="32" />
        <a-form ref="formRef" name="new-comment" layout="vertical" :model="form" :rules="rules" class="comment-new-form" @finish="postComment">
          <a-alert
            v-if="serverErrors.form.length > 0"
            type="error"
            show-icon
            :message="serverErrors.form.join(' ')"
            class="comment-alert"
          />
          <a-form-item name="body" :label="`Comment as ${auth.user.username}`" v-bind="serverErrors.itemProps('body')">
            <a-textarea
              v-model:value="form.body"
              :auto-size="{ minRows: 3, maxRows: 12 }"
              placeholder="Write a comment (plain text)…"
              :disabled="posting"
            />
          </a-form-item>
          <a-button type="primary" html-type="submit" :loading="posting">Post comment</a-button>
        </a-form>
      </div>
    </a-card>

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
    >
      <template #renderItem="{ item }">
        <a-list-item :key="item.id">
          <a-comment class="comment">
            <template #avatar>
              <UserAvatar :src="commentBy(item).avatarUrl" :name="commentBy(item).name" :size="32" />
            </template>
            <template #author>
              <NuxtLink v-if="commentBy(item).username" :to="profilePath(commentBy(item).username!)" class="comment-author">
                {{ commentBy(item).name }}
              </NuxtLink>
              <span v-else class="comment-author">{{ commentBy(item).name }}</span>
              <!-- Only the article's author is ever sent non-public comments. -->
              <StatusTag v-if="item.status !== 'public'" :status="item.status" class="comment-tag" />
            </template>
            <template #datetime>
              <LocalTime :iso="item.created_at" />
            </template>
            <template #content>
              <!-- Plain text: interpolation escapes it; line breaks kept by CSS. -->
              <p class="comment-body">{{ item.body }}</p>
            </template>
            <template v-if="isArticleAuthor" #actions>
              <a-popconfirm
                title="Delete this comment?"
                description="This cannot be undone."
                ok-text="Delete"
                :ok-button-props="{ danger: true, loading: deletingId === item.id }"
                @confirm="deleteComment(item)"
              >
                <a-button type="link" size="small" danger :loading="deletingId === item.id" class="comment-delete">
                  Delete
                </a-button>
              </a-popconfirm>
            </template>
          </a-comment>
        </a-list-item>
      </template>
    </a-list>
  </section>
</template>

<style scoped>
.comments {
  margin-top: 32px;
}
.comment-new {
  margin-bottom: 16px;
}
.comment-new-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.comment-new-form {
  flex: 1;
  min-width: 0;
}
.comment-alert {
  margin-bottom: 16px;
}
.comment {
  width: 100%;
}
.comment :deep(.ant-comment-inner) {
  padding: 0;
}
.comment-author {
  font-weight: 500;
}
.comment-tag {
  margin-left: 8px;
}
.comment-body {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.comment-delete {
  padding: 0;
}
</style>
