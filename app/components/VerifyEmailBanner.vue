<script setup lang="ts">
import { useDocumentVisibility } from '@vueuse/core'

// At the top of every page (layouts/default.vue) while the signed-in user's
// email address is not verified: "Verify your email: we sent a link to
// {email}." with Resend. Renders nothing while auth is unknown (SSR,
// hydration: `unverified` is false then), so both sides match.
//
// When the tab becomes visible again while unverified, /me is fetched again:
// the user probably verified in another tab, and the banner and the notices
// in the forms then go away without a reload.
//
// Not on /verify-email, which has its own "Send a new link".
const auth = useAuthStore()
const verification = useEmailVerificationStore()
const route = useRoute()

const visibility = useDocumentVisibility()
watch(visibility, (state) => {
  if (state === 'visible' && verification.unverified) verification.refreshUser()
})

const show = computed(() => verification.unverified && route.path !== '/verify-email')
</script>

<template>
  <a-alert v-if="show" type="warning" show-icon class="verify-banner">
    <template #message>
      <span class="verify-banner-body">
        <span>Verify your email: we sent a link to <strong class="verify-banner-email">{{ auth.user?.email }}</strong>.</span>
        <ResendVerificationButton />
      </span>
    </template>
  </a-alert>
</template>

<style scoped>
.verify-banner {
  margin-bottom: 16px;
}
.verify-banner-body {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
}
.verify-banner-email {
  overflow-wrap: anywhere;
}
</style>
