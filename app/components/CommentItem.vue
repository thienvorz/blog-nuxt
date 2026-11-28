<script setup lang="ts">
import type { Comment } from '~/types'

// One comment or reply: avatar, "author · time", the text, the actions.
// Plain text only: interpolation escapes it, CSS keeps the line breaks.
// - A reply to a reply starts with "@username" (mentionOf: not when the
//   author answered their own reply; reply_to, linking to the
//   profile). It is its own element, never part of the body.
// - A deleted placeholder shows only "This comment was deleted": no author,
//   avatar, text or actions (its replies are rendered by the parent).
// - Reply is shown to everyone, guests and unknown auth included (the parent
//   sends guests to the login page), so SSR and hydration render the same.
//   Edit and Delete depend on the user, so they appear only once auth is known.
// - "edited" comes from edited_at (set only when the text changed), never
//   from updated_at; the tooltip shows when.
// - While `editing`, the default slot (the parent's edit form) replaces the
//   text and the actions.
const props = withDefaults(
  defineProps<{
    comment: Comment
    // A reply: a smaller avatar.
    reply?: boolean
    canReply?: boolean
    canEdit?: boolean
    canDelete?: boolean
    editing?: boolean
    deleting?: boolean
    // A top-level comment with replies: deleting it leaves a placeholder.
    hasReplies?: boolean
  }>(),
  { reply: false, canReply: false, canEdit: false, canDelete: false, editing: false, deleting: false, hasReplies: false },
)
const emit = defineEmits<{ reply: []; edit: []; delete: [] }>()

const by = computed(() => commentBy(props.comment))
const mention = computed(() => mentionOf(props.comment))
</script>

<template>
  <div v-if="comment.deleted" class="comment comment-placeholder" :class="{ 'comment-is-reply': reply }" :data-comment-id="comment.id">
    <p class="comment-deleted">This comment was deleted</p>
  </div>

  <div v-else class="comment" :class="{ 'comment-is-reply': reply }" :data-comment-id="comment.id">
    <UserAvatar :src="by.avatarUrl" :name="by.name" :size="reply ? 24 : 32" class="comment-avatar" />
    <div class="comment-main">
      <div class="comment-meta">
        <NuxtLink v-if="by.username" :to="profilePath(by.username)" class="comment-author">{{ by.name }}</NuxtLink>
        <span v-else class="comment-author">{{ by.name }}</span>
        <!-- Only the article's author is ever sent non-public comments. -->
        <StatusTag v-if="comment.status !== 'public'" :status="comment.status" class="comment-tag" />
        <span aria-hidden="true">·</span>
        <LocalTime :iso="comment.created_at" class="comment-time" />
        <template v-if="comment.edited_at">
          <span aria-hidden="true">·</span>
          <a-tooltip>
            <template #title>Edited <LocalTime :iso="comment.edited_at" /></template>
            <span class="comment-edited">edited</span>
          </a-tooltip>
        </template>
      </div>
      <!-- The edit form, or the text: on one line on purpose (white-space: pre-wrap would show template whitespace). -->
      <slot v-if="editing" />
      <p v-else class="comment-body"><NuxtLink v-if="mention" :to="profilePath(mention.username)" class="comment-mention">@{{ mention.username }}</NuxtLink>{{ mention ? ' ' : '' }}{{ comment.body }}</p>
      <div v-if="!editing && (canReply || canEdit || canDelete)" class="comment-actions">
        <a-button v-if="canReply" type="link" size="small" class="comment-action" @click="emit('reply')">Reply</a-button>
        <a-button v-if="canEdit" type="link" size="small" class="comment-action" @click="emit('edit')">Edit</a-button>
        <a-popconfirm
          v-if="canDelete"
          title="Delete this comment?"
          :description="hasReplies ? 'Its replies stay; the comment shows as deleted.' : 'This cannot be undone.'"
          ok-text="Delete"
          :ok-button-props="{ danger: true, loading: deleting }"
          placement="topLeft"
          @confirm="emit('delete')"
        >
          <a-button type="link" size="small" danger :loading="deleting" class="comment-action">Delete</a-button>
        </a-popconfirm>
      </div>
    </div>
  </div>
</template>

<style scoped>
.comment {
  display: flex;
  align-items: flex-start;
  gap: var(--token-margin-sm);
}
.comment-is-reply {
  gap: var(--token-margin-xs);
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
a.comment-author:focus-visible,
.comment-mention:hover,
.comment-mention:focus-visible {
  color: var(--token-color-primary);
}
.comment-tag {
  margin: 0;
}
.comment-body {
  margin: 0;
  color: var(--token-color-text);
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.comment-mention {
  color: var(--token-color-primary);
  font-weight: 600;
}
.comment-edited {
  cursor: default;
}
.comment-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--token-margin-sm);
  margin-top: var(--token-margin-xxs);
}
.comment-action {
  height: auto;
  padding: 0;
  font-size: var(--token-font-size-sm);
  line-height: 22px;
}
.comment-action:not(.ant-btn-dangerous) {
  color: var(--token-color-text-tertiary);
}
.comment-action:not(.ant-btn-dangerous):hover,
.comment-action:not(.ant-btn-dangerous):focus-visible {
  color: var(--token-color-primary);
}
.comment-deleted {
  margin: 0;
  padding: var(--token-margin-xs) var(--token-margin-sm);
  border-radius: var(--token-radius);
  background: var(--token-color-fill);
  color: var(--token-color-text-tertiary);
  font-size: var(--token-font-size-sm);
  font-style: italic;
}
</style>
