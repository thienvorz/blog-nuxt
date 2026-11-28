<script setup lang="ts">
import { message } from 'ant-design-vue'

import type { Comment, CommentEditParams, CommentParams, CommentThread, CommentsResponse } from '~/types'

// The comments under an article: GET /api/v1/articles/:id/comments returns
// top-level comments with their replies (one level). Shown newest first,
// replies oldest first under their comment (toThreads). Plain text, never HTML.
//
// - The public comments are server-rendered (the server is a guest).
// - The article's author also sees non-public comments, so the list is
//   fetched again when the viewer turns out to be (or stops being) the author.
// - Logged-in users get the form; guests a "Log in to comment" link; while
//   auth is unknown (SSR, hydration) neither, so both sides render the same.
// - Reply on every comment and reply (not placeholders) opens one form under
//   the thread; guests go to the login page. A reply to a reply is sent with
//   that reply's id: Rails puts it in the same thread and sets reply_to.
// - Edit (the comment's author, not placeholders): an inline form in place of
//   the text; one at a time, independent of the reply form.
// - Delete: the comment's author or the article's author (Popconfirm).
// - New, replied and edited comments are updated locally from the response.
//   After a delete the list is fetched again: Rails decides between a
//   placeholder and removing it (and a placeholder whose last reply goes).
// - A 404/422 because the comment is gone or now a placeholder (deleted
//   meanwhile, by someone else too: isGoneError) shows a message and fetches
//   the list again; forms whose comment is gone then close.
// - An unverified email address can't post comments or replies (403): the
//   new-comment form and the reply form show a notice with Resend instead.
//   Their drafts live here, so they come back once the user is verified. A
//   403 errors.email_verification anyway (stale state) is shown in the form
//   and fetches /me again, which turns the form into the notice.
const props = defineProps<{ articleId: number; articleUserId: number }>()
// After a comment or reply was posted or deleted here (also "already
// deleted": it was in the list), so the page can keep the article's
// comments_count in sync (countDelta).
const emit = defineEmits<{ added: [comment: Comment]; deleted: [comment: Comment] }>()

const auth = useAuthStore()
const route = useRoute()
const { $api } = useNuxtApp()
const loginFirst = useLoginFirst()
const verification = useEmailVerificationStore()
const themeVars = useThemeVars()

const commentsUrl = () => `/articles/${props.articleId}/comments`

// Not awaited: the article does not wait for its comments on the client.
// During SSR useFetch still waits (server prefetch), so they are in the HTML.
const { data, error, status, refresh } = useApiFetch<CommentsResponse>(commentsUrl)

const isArticleAuthor = computed(() => auth.isAuthor(props.articleUserId))
watch(isArticleAuthor, () => refresh())
// null for guests and while auth is unknown (SSR, hydration): no Edit/Delete.
const userId = computed(() => auth.user?.id ?? null)

// data keeps the API's order; threads is the order shown.
const list = computed(() => data.value?.comments ?? [])
const threads = computed(() => toThreads(list.value))
const count = computed(() => visibleCount(list.value))
const loadError = computed(() => (error.value ? toApiError(error.value).message : null))

function setComments(comments: CommentThread[]) {
  data.value = { comments }
}

async function createComment(params: CommentParams): Promise<Comment> {
  // commenter is left out: Rails uses the username. A reply to a private
  // comment comes back private (Rails), so the response's status counts.
  let comment: Comment
  try {
    comment = await $api<Comment>(commentsUrl(), { method: 'POST', body: { comment: params } })
  } catch (error) {
    if (isEmailVerificationError(toApiError(error))) verification.refreshUser()
    throw error
  }
  const next = addComment(list.value, comment)
  if (next) setComments(next)
  else await refresh()
  emit('added', comment)
  return comment
}

// The comment a request was about is gone or changed meanwhile (isGoneError):
// shows a message and fetches the list again. Returns false for any other
// error, which the caller shows (in the form, or as a message).
async function handleGone(error: unknown, action: 'reply' | 'edit' | 'delete', text: string): Promise<boolean> {
  if (!isGoneError(toApiError(error), action)) return false
  message.warning(text)
  await refresh()
  return true
}

// New comment
const newBody = ref('')

async function postComment(body: string) {
  await createComment({ body, status: 'public' })
  message.success('Comment posted.')
}

// Reply: one form at a time, under the thread of the comment it answers.
interface ReplyTarget {
  threadId: number
  commentId: number
}
const replyTarget = ref<ReplyTarget | null>(null)
// The draft survives moving the form to another comment, not Cancel.
const replyBody = ref('')
const replyComment = computed(() => (replyTarget.value ? findComment(list.value, replyTarget.value.commentId) : undefined))
const replyBy = computed(() => (replyComment.value ? commentBy(replyComment.value) : null))
// Answering your own comment or reply: "Replying to yourself", not "@you".
const replyToSelf = computed(() => !!replyComment.value && isCommentAuthor(replyComment.value, userId.value))

function closeReply() {
  replyTarget.value = null
  replyBody.value = ''
}

// After a refetch (or logout) the answered comment may be gone or a placeholder.
watch([replyComment, () => auth.isLoggedIn], ([comment, loggedIn]) => {
  if (replyTarget.value && (!loggedIn || !comment || !canReply(comment))) closeReply()
})

async function openReply(thread: CommentThread, comment: Comment) {
  // Waits for auth right after hydration; guests go to /login?redirect=.
  if (!(await loginFirst())) return
  replyTarget.value = { threadId: thread.id, commentId: comment.id }
}

async function postReply(body: string): Promise<boolean> {
  const target = replyTarget.value
  if (!target) return false
  try {
    await createComment({ body, status: 'public', parent_id: target.commentId })
  } catch (error) {
    if (await handleGone(error, 'reply', 'Your reply was not posted: that comment was deleted.')) return false
    throw error
  }
  closeReply()
  message.success('Reply posted.')
  return true
}

// Edit: one at a time, in place of the comment's text.
const editingId = ref<number | null>(null)
const editBody = ref('')
const editingComment = computed(() => (editingId.value === null ? undefined : findComment(list.value, editingId.value)))

function closeEdit() {
  editingId.value = null
  editBody.value = ''
}

// After a refetch (or logout) the comment may be gone, a placeholder or not
// the user's any more.
watch([editingComment, userId], ([comment, id]) => {
  if (editingId.value !== null && (!comment || !canEdit(comment, id))) closeEdit()
})

function openEdit(comment: Comment) {
  editingId.value = comment.id
  editBody.value = comment.body ?? ''
}

async function saveEdit(body: string): Promise<boolean> {
  const comment = editingComment.value
  if (!comment) return false
  // Unchanged text: Rails would keep edited_at as it is anyway.
  if (body === comment.body) {
    closeEdit()
    return true
  }
  let saved: Comment
  try {
    const params: CommentEditParams = { body }
    saved = await $api<Comment>(`${commentsUrl()}/${comment.id}`, { method: 'PATCH', body: { comment: params } })
  } catch (error) {
    if (await handleGone(error, 'edit', 'Your changes were not saved: the comment was deleted.')) return false
    throw error
  }
  const next = replaceComment(list.value, saved)
  if (next) setComments(next)
  else await refresh()
  closeEdit()
  message.success('Comment updated.')
  return true
}

// Delete: the comment's author or the article's author. Rails decides what
// remains, so the list is fetched again. comments_count follows the comment
// as it was listed (countDelta: nothing for a placeholder).
const deletingId = ref<number | null>(null)

async function deleteComment(comment: Comment) {
  deletingId.value = comment.id
  try {
    await $api(`${commentsUrl()}/${comment.id}`, { method: 'DELETE' })
    emit('deleted', comment)
    message.success('Comment deleted.')
    await refresh()
  } catch (error) {
    // Deleted meanwhile (by its author or the article's author): it is gone
    // either way, and was counted in the page's comments_count.
    if (await handleGone(error, 'delete', 'This comment was already deleted.')) emit('deleted', comment)
    else message.error(toApiError(error).message)
  } finally {
    deletingId.value = null
  }
}
</script>

<template>
  <section id="comments" class="comments" :style="themeVars" aria-labelledby="comments-title">
    <h2 id="comments-title" class="comments-title">
      Comments<template v-if="count > 0"> ({{ count }})</template>
    </h2>

    <template v-if="auth.isLoggedIn && auth.user">
      <VerifyEmailNotice v-if="verification.unverified" action="write comments" class="comment-alert" />
      <div v-else class="comment-new">
        <UserAvatar :src="auth.user.avatar?.tiny" :name="auth.user.username" :size="32" />
        <CommentForm
          v-model:body="newBody"
          name="new-comment"
          submit-label="Post"
          placeholder="Write a comment…"
          label="Your comment"
          :submit="postComment"
        />
      </div>
    </template>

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

    <a-skeleton v-else-if="!data && status === 'pending'" active avatar :paragraph="{ rows: 2 }" />

    <p v-else-if="threads.length === 0" class="comment-empty">No comments yet.</p>

    <ol v-else class="comment-threads">
      <li v-for="thread in threads" :key="thread.id" class="comment-thread">
        <CommentItem
          :comment="thread"
          :can-reply="canReply(thread)"
          :can-edit="canEdit(thread, userId)"
          :can-delete="canDelete(thread, userId, isArticleAuthor)"
          :editing="editingId === thread.id"
          :deleting="deletingId === thread.id"
          :has-replies="thread.replies.length > 0"
          @reply="openReply(thread, thread)"
          @edit="openEdit(thread)"
          @delete="deleteComment(thread)"
        >
          <CommentForm
            v-model:body="editBody"
            :name="`edit-${thread.id}`"
            submit-label="Save"
            placeholder="Edit your comment…"
            label="Edit your comment"
            cancelable
            autofocus
            :submit="saveEdit"
            @cancel="closeEdit"
          />
        </CommentItem>

        <ol v-if="thread.replies.length > 0" class="comment-replies" :aria-label="`Replies to ${thread.deleted ? 'a deleted comment' : commentBy(thread).name}`">
          <li v-for="reply in thread.replies" :key="reply.id" class="comment-reply">
            <CommentItem
              :comment="reply"
              reply
              :can-reply="canReply(reply)"
              :can-edit="canEdit(reply, userId)"
              :can-delete="canDelete(reply, userId, isArticleAuthor)"
              :editing="editingId === reply.id"
              :deleting="deletingId === reply.id"
              @reply="openReply(thread, reply)"
              @edit="openEdit(reply)"
              @delete="deleteComment(reply)"
            >
              <CommentForm
                v-model:body="editBody"
                :name="`edit-${reply.id}`"
                submit-label="Save"
                placeholder="Edit your reply…"
                label="Edit your reply"
                :min-rows="1"
                cancelable
                autofocus
                :submit="saveEdit"
                @cancel="closeEdit"
              />
            </CommentItem>
          </li>
        </ol>

        <div v-if="replyTarget?.threadId === thread.id && auth.user && replyBy" class="comment-reply-form">
          <UserAvatar :src="auth.user.avatar?.tiny" :name="auth.user.username" :size="24" class="comment-reply-avatar" />
          <div class="comment-reply-main">
            <p class="comment-replying">
              Replying to
              <template v-if="replyToSelf">yourself</template>
              <NuxtLink v-else-if="replyBy.username" :to="profilePath(replyBy.username)" class="comment-replying-name">@{{ replyBy.username }}</NuxtLink>
              <span v-else class="comment-replying-name">{{ replyBy.name }}</span>
            </p>
            <!-- The form is keyed by the answered comment: moving it focuses it again, the draft stays. -->
            <VerifyEmailNotice v-if="verification.unverified" action="reply" closable @close="closeReply" />
            <CommentForm
              v-else
              :key="replyTarget.commentId"
              v-model:body="replyBody"
              :name="`reply-${thread.id}`"
              submit-label="Reply"
              placeholder="Write a reply…"
              :label="replyToSelf ? 'Your reply to yourself' : `Your reply to ${replyBy.name}`"
              :min-rows="1"
              cancelable
              autofocus
              :submit="postReply"
              @cancel="closeReply"
            />
          </div>
        </div>
      </li>
    </ol>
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
.comment-alert {
  margin-bottom: var(--token-margin);
}
.comment-empty {
  margin: 0;
  padding: var(--token-margin) 0;
  color: var(--token-color-text-tertiary);
}

/* Threads: a thin line between them; replies indented one level, aligned
   with the comment's text (avatar 32px + gap). */
.comment-threads,
.comment-replies {
  margin: 0;
  padding: 0;
  list-style: none;
}
.comment-thread {
  padding: var(--token-margin) 0;
  border-top: 1px solid var(--token-color-border);
}
.comment-replies,
.comment-reply-form {
  margin-top: var(--token-margin-sm);
  padding-inline-start: 44px;
}
.comment-reply + .comment-reply {
  margin-top: var(--token-margin-sm);
}
.comment-reply-form {
  display: flex;
  align-items: flex-start;
  gap: var(--token-margin-xs);
}
.comment-reply-avatar {
  flex: none;
}
.comment-reply-main {
  flex: 1;
  min-width: 0;
}
.comment-replying {
  margin: 0 0 var(--token-margin-xxs);
  overflow: hidden;
  color: var(--token-color-text-tertiary);
  font-size: var(--token-font-size-sm);
  line-height: 22px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.comment-replying-name {
  color: var(--token-color-text);
  font-weight: 600;
}
a.comment-replying-name:hover,
a.comment-replying-name:focus-visible {
  color: var(--token-color-primary);
}
@media (max-width: 575px) {
  .comment-replies,
  .comment-reply-form {
    padding-inline-start: 28px;
  }
}
</style>
