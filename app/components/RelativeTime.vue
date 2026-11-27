<script setup lang="ts">
// "2 hours ago", with the full date in a tooltip.
// - The relative text is measured against useNow(): the server's clock during
//   SSR and hydration (same text on both sides), then the browser's, ticking
//   once a minute.
// - The tooltip shows the reader's local date and time. It is only rendered
//   when opened, on the client; before mounting it says UTC, like <LocalTime>.
const props = defineProps<{ iso: string }>()

const now = useNow()
const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})

const relative = computed(() => formatRelative(props.iso, now.value))
const full = computed(() => formatDate(props.iso, mounted.value ? 'local' : 'utc'))
</script>

<template>
  <a-tooltip :title="full">
    <time :datetime="iso" class="relative-time">{{ relative }}</time>
  </a-tooltip>
</template>

<style scoped>
.relative-time {
  white-space: nowrap;
}
</style>
