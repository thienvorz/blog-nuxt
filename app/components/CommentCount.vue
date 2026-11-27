<script setup lang="ts">
import { MessageOutlined } from '@ant-design/icons-vue'

// The number of public comments (the API's comments_count), linking to the
// comments: `to` is the article's comments section.
const props = defineProps<{ count: number; to: string }>()

const label = computed(() => `${props.count} ${props.count === 1 ? 'comment' : 'comments'}`)
</script>

<template>
  <NuxtLink :to="to" class="comment-count" :aria-label="label" :title="label">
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
  color: rgba(0, 0, 0, 0.45);
  font-variant-numeric: tabular-nums;
}
.comment-count:hover {
  color: #1677ff;
}
</style>
