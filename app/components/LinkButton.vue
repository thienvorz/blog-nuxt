<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

// An Ant Design button that is a real link (<a href>), navigating client-side.
// Avoids <NuxtLink><a-button></NuxtLink>, which nests a <button> inside an <a>.
// Other attributes (type, size, danger, ghost...) go to <a-button>.
defineOptions({ inheritAttrs: false })
defineProps<{ to: RouteLocationRaw }>()
</script>

<template>
  <NuxtLink v-slot="{ href, navigate }" :to="to" custom>
    <a-button v-bind="$attrs" :href="href ?? undefined" @click="navigate">
      <template v-if="$slots.icon" #icon><slot name="icon" /></template>
      <slot />
    </a-button>
  </NuxtLink>
</template>
