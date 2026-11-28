<script setup lang="ts">
// "Resend" for the verification email (POST /me/email_verification through
// the email-verification store) and its result next to it. Every instance
// shows the same shared state. Rendered for logged-in unverified users only.
withDefaults(defineProps<{ label?: string; size?: 'small' | 'middle'; type?: 'default' | 'primary' }>(), {
  label: 'Resend',
  size: 'small',
  type: 'default',
})

const verification = useEmailVerificationStore()
</script>

<template>
  <span class="resend">
    <a-button
      :size="size"
      :type="type"
      :loading="verification.resendStatus === 'sending'"
      @click="verification.resend()"
    >
      {{ label }}
    </a-button>
    <!-- Always in the DOM, so screen readers announce the result. -->
    <span role="status" class="resend-result">
      <a-typography-text v-if="verification.resendStatus === 'sent'" type="success">Sent: check your inbox.</a-typography-text>
      <a-typography-text v-else-if="verification.resendStatus === 'error'" type="danger">{{ verification.resendError }}</a-typography-text>
    </span>
  </span>
</template>

<style scoped>
.resend {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}
</style>
