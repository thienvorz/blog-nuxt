<script setup lang="ts">
import { message } from 'ant-design-vue'

import type { Article } from '~/types'

// Write a new article: POST /api/v1/articles (components/ArticleForm.vue).
// Needs login. The server renders as a guest, so SSR and hydration show a
// skeleton; the form appears once the session is known.
definePageMeta({ middleware: 'auth' })

usePageSeo(() => ({ title: 'New article', path: '/articles/new', noindex: true }))

const auth = useAuthStore()

async function onSaved(article: Article) {
  message.success('Article created.')
  await navigateTo(`/articles/${article.id}`, { replace: true })
}
</script>

<template>
  <a-typography-title :level="2">New article</a-typography-title>

  <ArticleForm v-if="auth.isLoggedIn" @saved="onSaved" />

  <a-card v-else>
    <a-skeleton active :paragraph="{ rows: 8 }" />
  </a-card>
</template>
