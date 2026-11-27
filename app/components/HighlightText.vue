<script setup lang="ts">
// Plain text with the search matches in <mark> (utils/highlight.ts). The text
// is rendered with {{ }}, never as HTML. Without a query it is just the text.
const props = defineProps<{
  text: string
  query?: string
}>()

const themeVars = useThemeVars()

const segments = computed(() => (props.query ? highlightSegments(props.text, props.query) : [{ text: props.text, match: false }]))
</script>

<template>
  <span><template v-for="(segment, index) in segments" :key="index"><mark v-if="segment.match" class="search-mark" :style="themeVars">{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template></span>
</template>

<style scoped>
.search-mark {
  padding: 0 1px;
  border-radius: 2px;
  background: var(--token-color-mark); /* Ant Design gold-3 */
  color: inherit;
}
</style>
