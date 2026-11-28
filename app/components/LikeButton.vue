<script setup lang="ts">
import { HeartFilled, HeartOutlined } from '@ant-design/icons-vue'
import { until } from '@vueuse/core'

import type { LikeTarget } from '~/utils/article-states'

// The heart with the like count. The count is server-rendered; the heart is
// "not liked" until the client has loaded the liked state (useArticleStates
// on the page), so SSR and hydration render the same.
// - Guests go to /login?redirect=<this page>.
// - Users toggle it optimistically (stores/article-states.ts); clicks while the
//   request runs are ignored.
const props = withDefaults(defineProps<{ article: LikeTarget; size?: 'small' | 'middle' }>(), { size: 'small' })

const themeVars = useThemeVars()
const auth = useAuthStore()
const states = useArticleStatesStore()
const route = useRoute()

const state = computed(() => states.likeView(props.article))
const label = computed(() => `Like (${state.value.count} ${state.value.count === 1 ? 'like' : 'likes'})`)

// Right after hydration auth may not be known yet: wait for it (once).
let waiting = false

async function onClick() {
  if (waiting) return
  if (!auth.isKnown) {
    waiting = true
    await until(() => auth.isKnown).toBe(true)
    waiting = false
  }
  if (!auth.isLoggedIn) {
    await navigateTo(loginLocation(route.fullPath))
    return
  }
  await states.toggleLike(props.article)
}
</script>

<template>
  <a-button
    type="text"
    :size="size"
    class="like-button"
    :style="themeVars"
    :class="{ 'like-button-liked': state.liked }"
    :aria-label="label"
    :aria-pressed="state.liked"
    :title="state.liked ? 'Unlike' : 'Like'"
    @click.prevent.stop="onClick"
  >
    <template #icon>
      <HeartFilled v-if="state.liked" />
      <HeartOutlined v-else />
    </template>
    <span class="like-count">{{ state.count }}</span>
  </a-button>
</template>

<style scoped>
.like-button {
  display: inline-flex;
  align-items: center;
  padding-inline: 6px;
  color: var(--token-color-text-tertiary);
}
.like-button-liked,
.like-button-liked:hover {
  color: var(--token-color-liked);
}
.like-count {
  font-variant-numeric: tabular-nums;
}
</style>
