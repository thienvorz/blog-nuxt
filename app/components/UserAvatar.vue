<script setup lang="ts">
// A user's avatar, or the first letter of their name when there is no image.
// a-avatar also falls back to the letter if the image fails to load.
const props = withDefaults(
  defineProps<{
    // An avatar variant URL (tiny 40×40 for small sizes, thumb 128×128 for large).
    src?: string | null
    // Username (or a comment's free-text name): the fallback letter and alt text.
    name: string
    size?: number | 'small' | 'default' | 'large'
  }>(),
  { src: null, size: 'default' },
)

// Array.from keeps an emoji or other non-BMP first character in one piece.
const letter = computed(() => (Array.from(props.name.trim())[0] ?? '?').toUpperCase())

// The same name always gets the same color (on server and client alike).
const COLORS = ['#f56a00', '#7265e6', '#ffbf00', '#00a2ae', '#1677ff', '#52c41a', '#eb2f96', '#fa8c16']
const color = computed(() => {
  let hash = 0
  for (const char of props.name.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return COLORS[hash % COLORS.length]
})
</script>

<template>
  <a-avatar
    :src="src || undefined"
    :alt="name"
    :size="size"
    :style="src ? undefined : { backgroundColor: color, color: '#fff' }"
    class="user-avatar"
  >
    {{ letter }}
  </a-avatar>
</template>

<style scoped>
.user-avatar {
  flex: none;
}
</style>
