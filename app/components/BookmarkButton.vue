<script setup lang="ts">
import type { BookmarkTarget } from '~/utils/article-states'

// "Save for later": the bookmark icon, no count (bookmarks are private).
// "Not saved" until the client has loaded the state (useArticleStates on the
// page), so SSR and hydration render the same.
// - Guests go to /login?redirect=<this page>.
// - Users toggle it optimistically (stores/article-states.ts); clicks while
//   the request runs are ignored.
const props = withDefaults(defineProps<{ article: BookmarkTarget; size?: 'small' | 'middle' }>(), { size: 'small' })

const themeVars = useThemeVars()
const states = useArticleStatesStore()
const loginFirst = useLoginFirst()

const state = computed(() => states.bookmarkView(props.article))

async function onClick() {
  if (await loginFirst()) await states.toggleBookmark(props.article)
}
</script>

<template>
  <a-button
    type="text"
    :size="size"
    class="bookmark-button"
    :style="themeVars"
    :class="{ 'bookmark-button-saved': state.bookmarked }"
    aria-label="Save for later"
    :aria-pressed="state.bookmarked"
    :title="state.bookmarked ? 'Remove from saved articles' : 'Save for later'"
    @click.prevent.stop="onClick"
  >
    <template #icon>
      <BookmarkIcon :filled="state.bookmarked" />
    </template>
  </a-button>
</template>

<style scoped>
/* The heart's padding instead of Ant's fixed icon-only width, so heart,
   comments and bookmark sit at even gaps. */
.bookmark-button.ant-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: auto;
  padding-inline: 6px;
  color: var(--token-color-text-tertiary);
}
.bookmark-button.bookmark-button-saved,
.bookmark-button.bookmark-button-saved:hover {
  color: var(--token-color-primary);
}
</style>
