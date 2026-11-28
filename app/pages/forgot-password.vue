<script setup lang="ts">
import type { Rule } from 'ant-design-vue/es/form'

// "Forgot your password?": POST /api/v1/password/forgot { email }. Rails
// always answers 202 with the same message, whether or not the account
// exists, and emails a reset link (15 minutes) only when it does. This page
// shows that message as it is and never says whether the account exists.
// 429 (3 per hour per address): the wait, from Retry-After.
//
// Works for guests and logged-in users alike (no guest middleware); a
// logged-in user gets a note and their address filled in once auth is known.
usePageSeo(() => ({ title: 'Forgot your password?', path: '/forgot-password', noindex: true }))

const auth = useAuthStore()
const { $api } = useNuxtApp()

const form = reactive({ email: '' })
const serverErrors = useServerErrors(form, ['email'])
const rules: Record<string, Rule[]> = { email: [ruleFrom('Email', validateEmail)] }

const submitting = ref(false)
// Rails' message after a 202, null while the form is shown.
const sentMessage = ref<string | null>(null)
const sentTo = ref('')

watch(
  () => auth.user?.email,
  (email) => {
    if (email && !form.email) form.email = email
  },
  { immediate: true },
)

async function onSubmit() {
  submitting.value = true
  serverErrors.reset()
  const email = form.email.trim()
  try {
    const response = await $api<{ message: string }>('/password/forgot', { method: 'POST', body: { email } })
    sentTo.value = email
    sentMessage.value = response.message
  } catch (error) {
    serverErrors.set(error)
  } finally {
    submitting.value = false
  }
}

function sendAgain() {
  sentMessage.value = null
}
</script>

<template>
  <div class="auth-page">
    <a-card>
      <a-result v-if="sentMessage" status="success" title="Check your inbox" class="forgot-result">
        <template #subTitle>
          <p class="forgot-message">{{ sentMessage }}</p>
          <p class="forgot-message">
            You entered <strong class="forgot-email">{{ sentTo }}</strong>. The link works once, for 15 minutes.
            Nothing there after a few minutes? Check your spam folder or send it again.
          </p>
        </template>
        <template #extra>
          <a-button @click="sendAgain">Send it again</a-button>
          <LinkButton v-if="auth.status === 'guest'" to="/login" type="primary">Back to log in</LinkButton>
        </template>
      </a-result>

      <template v-else>
        <a-typography-title :level="2">Forgot your password?</a-typography-title>
        <a-typography-paragraph type="secondary">
          Enter the email address of your account and we'll send you a link to choose a new password.
        </a-typography-paragraph>

        <a-alert
          v-if="auth.isLoggedIn"
          type="info"
          show-icon
          class="auth-alert"
          message="You're logged in. Resetting your password logs you out on every device, this one included."
        />

        <a-alert
          v-if="serverErrors.form.length > 0"
          type="error"
          show-icon
          :message="serverErrors.form.join(' ')"
          class="auth-alert"
        />

        <a-form name="forgot-password" layout="vertical" :model="form" :rules="rules" @finish="onSubmit">
          <a-form-item label="Email" name="email" v-bind="serverErrors.itemProps('email')">
            <a-input v-model:value="form.email" type="email" autocomplete="email" :disabled="submitting" />
          </a-form-item>

          <a-button type="primary" html-type="submit" block :loading="submitting">Send the link</a-button>
        </a-form>

        <p v-if="auth.status === 'guest'" class="auth-switch">
          Remembered it? <NuxtLink to="/login">Log in</NuxtLink>
        </p>
      </template>
    </a-card>
  </div>
</template>

<style scoped>
.auth-page {
  max-width: 420px;
  margin: 24px auto 0;
}
.auth-alert {
  margin-bottom: 16px;
}
.auth-switch {
  margin: 16px 0 0;
  text-align: center;
}
.forgot-result {
  padding: 24px 0;
}
.forgot-message {
  margin: 0 0 8px;
}
.forgot-email {
  overflow-wrap: anywhere;
}
</style>
