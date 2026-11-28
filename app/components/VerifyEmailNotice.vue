<script setup lang="ts">
// In place of a form that would answer 403 errors.email_verification (new
// article, new comment, reply): "Verify your email address to {action}." with
// Resend. Logged-in unverified users only (client side).
defineProps<{ action: string; closable?: boolean }>()
const emit = defineEmits<{ close: [] }>()

const auth = useAuthStore()
</script>

<template>
  <a-alert type="info" show-icon :closable="closable" class="verify-notice" @close="emit('close')">
    <template #message>Verify your email address to {{ action }}.</template>
    <template #description>
      <span class="verify-notice-body">
        <span>Open the link we sent to <strong class="verify-notice-email">{{ auth.user?.email }}</strong>.</span>
        <ResendVerificationButton />
      </span>
    </template>
  </a-alert>
</template>

<style scoped>
.verify-notice-body {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
}
.verify-notice-email {
  overflow-wrap: anywhere;
}
</style>
