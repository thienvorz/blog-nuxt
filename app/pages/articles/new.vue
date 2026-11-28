<script setup lang="ts">
import { message } from 'ant-design-vue'

import type { Article } from '~/types'

// Write a new article: POST /api/v1/articles (components/ArticleForm.vue).
// Needs login. The server renders as a guest, so SSR and hydration show a
// skeleton; the form appears once the session is known.
//
// An unverified email address can't create articles (403), so those users
// get a notice with Resend instead of the form, until they verify (the store
// refetches /me, e.g. when the tab becomes visible again). Once the form has
// been shown it stays, even if the user turns out to be unverified after all
// (a stale state, then a 403): a typed article is never thrown away; the form
// shows the 403 with Resend instead.
definePageMeta({ middleware: 'auth' })

usePageSeo(() => ({ title: 'New article', path: '/articles/new', noindex: true }))

const auth = useAuthStore()
const verification = useEmailVerificationStore()

const formShown = ref(false)
watch(
  [() => auth.user?.id, () => verification.unverified],
  ([userId, unverified], previous) => {
    // Another user (login in another tab): decide again.
    if (previous && userId !== previous[0]) formShown.value = false
    if (userId && !unverified) formShown.value = true
  },
  { immediate: true },
)

async function onSaved(article: Article) {
  message.success('Article created.')
  await navigateTo(articlePath(article), { replace: true })
}
</script>

<template>
  <a-typography-title :level="2">New article</a-typography-title>

  <ArticleForm v-if="auth.isLoggedIn && formShown" @saved="onSaved" />

  <VerifyEmailNotice v-else-if="auth.isLoggedIn" action="write articles" />

  <a-card v-else>
    <a-skeleton active :paragraph="{ rows: 8 }" />
  </a-card>
</template>
