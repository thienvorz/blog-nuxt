<script setup lang="ts">
// The article list is the home page. Redirect on the server (a real HTTP
// redirect during SSR) as well as on client-side navigation.
await navigateTo('/articles', { redirectCode: 301, replace: true })
</script>

<template>
  <div />
</template>
