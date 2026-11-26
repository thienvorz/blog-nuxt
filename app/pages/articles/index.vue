<script setup lang="ts">
import type { ArticlesResponse } from '~/types'

// STEP 1 PLACEHOLDER, replaced by the real article list in step 2.
// It proves the chain SSR -> Nitro proxy -> Rails: the request is made on the
// server during SSR, through server/middleware/rails-proxy.ts.
useHead({ title: 'Articles' })

const { data, error } = await useFetch<ArticlesResponse>('/api/v1/articles', {
  query: { per_page: 1 },
})
</script>

<template>
  <a-card title="Articles">
    <a-result v-if="error" status="error" title="Could not reach the API" :sub-title="error.message" />
    <a-result
      v-else
      status="success"
      title="The Rails API is reachable through the proxy"
      :sub-title="`It reports ${data?.meta.total_count ?? 0} listed articles. The real list comes in step 2.`"
    />
  </a-card>
</template>
