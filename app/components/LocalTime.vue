<script setup lang="ts">
// A timestamp in the reader's locale and timezone. The server doesn't know
// those, so SSR and hydration render UTC (identical on both sides, no
// hydration mismatch), and the local form replaces it once mounted.
const props = defineProps<{ iso: string }>()

const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})

const text = computed(() => formatDate(props.iso, mounted.value ? 'local' : 'utc'))
</script>

<template>
  <time :datetime="iso">{{ text }}</time>
</template>
