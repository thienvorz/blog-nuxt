<script setup lang="ts">
import type { NuxtError } from '#app'

// Shown for unknown URLs (404) and for errors thrown while rendering a page.
// Inside the default layout, so the header stays.
const props = defineProps<{ error: NuxtError }>()

const notFound = computed(() => props.error.statusCode === 404)
// Rails didn't answer (502/503/504): Render is waking up. Pages handle this
// themselves; this covers errors thrown elsewhere.
const unavailable = computed(() => isUnavailableStatus(props.error.statusCode))

useHead({ title: notFound.value ? 'Not found' : unavailable.value ? 'Waking up' : 'Error' })

function backToArticles() {
  clearError({ redirect: '/articles' })
}

// Render the same URL again from scratch, now that the API may be awake.
function reload() {
  reloadNuxtApp({ force: true })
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
        <ServerWaking v-else-if="unavailable" @retry="reload" />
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
