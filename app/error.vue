<script setup lang="ts">
import type { NuxtError } from '#app'

// Shown for unknown URLs (404) and for errors thrown while rendering a page.
// Inside the default layout, so the header stays.
const props = defineProps<{ error: NuxtError }>()

const notFound = computed(() => props.error.statusCode === 404)

useHead({ title: notFound.value ? 'Not found' : 'Error' })

function backToArticles() {
  clearError({ redirect: '/articles' })
}
</script>

<template>
  <!-- error.vue replaces app.vue, so it needs its own AExtractStyle (SSR styles). -->
  <AExtractStyle>
    <a-config-provider :theme="appTheme">
      <NuxtLayout>
        <a-result
          v-if="notFound"
          status="404"
          title="Page not found"
          sub-title="There is nothing at this address."
        >
          <template #extra>
            <a-button type="primary" @click="backToArticles">Back to articles</a-button>
          </template>
        </a-result>
        <a-result
          v-else
          status="error"
          title="Something went wrong"
          :sub-title="error.statusMessage || error.message"
        >
          <template #extra>
            <a-button type="primary" @click="backToArticles">Back to articles</a-button>
          </template>
        </a-result>
      </NuxtLayout>
    </a-config-provider>
  </AExtractStyle>
</template>
