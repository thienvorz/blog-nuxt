<script setup lang="ts">
import { MessageOutlined } from '@ant-design/icons-vue'

// The number of public comments (the API's comments_count), linking to the
// comments: `to` is the article's comments section.
const props = defineProps<{ count: number; to: string }>()

const themeVars = useThemeVars()

const label = computed(() => `${props.count} ${props.count === 1 ? 'comment' : 'comments'}`)
</script>

<template>
  <NuxtLink :to="to" class="comment-count" :style="themeVars" :aria-label="label" :title="label">
    <MessageOutlined />
    <span>{{ count }}</span>
  </NuxtLink>
</template>

<style scoped>
.comment-count {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 6px;
  color: var(--token-color-text-tertiary);
  font-variant-numeric: tabular-nums;
}
.comment-count:hover {
  color: var(--token-color-primary);
}
</style>
