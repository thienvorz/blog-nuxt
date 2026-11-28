<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'

// /reset-password?token=... (or #token=...): the link in the password reset
// email (15 minutes, once). POST /api/v1/password/reset { token, password,
// password_confirmation }.
//
// - The token is read after mount, removed from the address bar and kept in
//   this component's memory only (useLinkToken); SSR and hydration show a
//   skeleton. No token (e.g. after a reload): "this link is incomplete".
// - 204: Rails has signed the user out everywhere (every access token and
//   refresh cookie, this browser's too). This tab forgets its session and
//   DELETE /auth/logout clears a now-revoked cookie, then /login says the
//   password changed. Other tabs fall out on their next refresh.
// - 422 token (invalid, expired, used): "invalid link" with a way to request
//   a new one. 422 password / password_confirmation: under the fields, the
//   form stays (the token still works). 429 and the rest: above the form.
usePageSeo(() => ({ title: 'Choose a new password', path: '/reset-password', noindex: true }))
const linkToken = useLinkToken()

type State = 'loading' | 'form' | 'invalid' | 'missing'

const FIELDS = ['password', 'password_confirmation'] as const

const auth = useAuthStore()
const { $api } = useNuxtApp()

const state = ref<State>('loading')
let token: string | null = null

const formRef = ref<FormInstance>()
const form = reactive({ password: '', password_confirmation: '' })
const serverErrors = useServerErrors(form, FIELDS)
const submitting = ref(false)

const rules: Record<string, Rule[]> = {
  password: [ruleFrom('New password', validateNewPassword)],
  password_confirmation: [ruleFrom('Password confirmation', (value) => validateConfirmation(value, form.password))],
}

// A changed password re-checks a confirmation that was already typed.
watch(
  () => form.password,
  () => {
    if (form.password_confirmation) formRef.value?.validateFields(['password_confirmation']).catch(() => {})
  },
)

onMounted(async () => {
  token = await linkToken.take()
  state.value = token ? 'form' : 'missing'
})

async function onSubmit() {
  if (!token) return
  submitting.value = true
  serverErrors.reset()
  try {
    await $api('/password/reset', { method: 'POST', body: { token, ...form } })
  } catch (error) {
    if (resetOutcome(toApiError(error)) === 'invalid-link') {
      token = null
      state.value = 'invalid'
    } else {
      serverErrors.set(error)
    }
    submitting.value = false
    return
  }
  token = null
  // Every session is revoked: forget this one, and clear its cookie (logout
  // always answers 204; it clears the cookie even when the session is gone).
  auth.clear()
  await auth.logout()
  await navigateTo({ path: '/login', query: { password_reset: '1' } }, { replace: true })
}
</script>

<template>
  <div class="reset-page">
    <a-card v-if="state === 'form'">
      <a-typography-title :level="2">Choose a new password</a-typography-title>
      <a-typography-paragraph type="secondary">
        After the change you are logged out on every device and log in again with the new password.
      </a-typography-paragraph>

      <a-alert
        v-if="auth.isLoggedIn"
        type="info"
        show-icon
        class="reset-alert"
        message="You're logged in. Changing the password here logs you out on every device, this one included."
      />

      <a-alert
        v-if="serverErrors.form.length > 0"
        type="error"
        show-icon
        :message="serverErrors.form.join(' ')"
        class="reset-alert"
      />

      <a-form ref="formRef" name="reset-password" layout="vertical" :model="form" :rules="rules" @finish="onSubmit">
        <a-form-item
          label="New password"
          name="password"
          :extra="`At least ${PASSWORD_MIN} characters.`"
          v-bind="serverErrors.itemProps('password')"
        >
          <a-input-password v-model:value="form.password" autocomplete="new-password" :disabled="submitting" />
        </a-form-item>

        <a-form-item
          label="Password confirmation"
          name="password_confirmation"
          v-bind="serverErrors.itemProps('password_confirmation')"
        >
          <a-input-password v-model:value="form.password_confirmation" autocomplete="new-password" :disabled="submitting" />
        </a-form-item>

        <a-button type="primary" html-type="submit" block :loading="submitting">Change password</a-button>
      </a-form>
    </a-card>

    <a-card v-else-if="state === 'invalid' || state === 'missing'">
      <a-result status="warning" :title="state === 'invalid' ? 'This link is invalid or has expired' : 'This link is incomplete'">
        <template #subTitle>
          <template v-if="state === 'invalid'">
            Password reset links work once and for 15 minutes. Request a new one.
          </template>
          <template v-else>
            Open the link from your email again (it is removed from the address bar once this page opens, so reloading
            doesn't work), or request a new one.
          </template>
        </template>
        <template #extra>
          <LinkButton to="/forgot-password" type="primary">Request a new link</LinkButton>
        </template>
      </a-result>
    </a-card>

    <!-- SSR and hydration: the token is read after mount. -->
    <a-card v-else>
      <a-skeleton active :paragraph="{ rows: 5 }" />
    </a-card>
  </div>
</template>

<style scoped>
.reset-page {
  max-width: 420px;
  margin: 24px auto 0;
}
.reset-alert {
  margin-bottom: 16px;
}
</style>
