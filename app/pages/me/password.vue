<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'

// PATCH /api/v1/me/password (auth.changePassword). Rails revokes every
// session of the user and answers with a new one for this device, which the
// store adopts. Then the page says that the other sessions were logged out.
// Needs login; skeleton until the session is known (like /me).
definePageMeta({ middleware: 'auth' })

usePageSeo(() => ({ title: 'Change password', path: '/me/password', noindex: true }))

const FIELDS = ['current_password', 'password', 'password_confirmation'] as const

const auth = useAuthStore()
const route = useRoute()

const formRef = ref<FormInstance>()
const form = reactive({ current_password: '', password: '', password_confirmation: '' })
const serverErrors = useServerErrors(form, FIELDS)
const submitting = ref(false)
const changed = ref(false)

const rules: Record<string, Rule[]> = {
  current_password: [ruleFrom('Current password', (value) => (value ? null : "can't be blank"))],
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

async function onSubmit() {
  submitting.value = true
  serverErrors.reset()
  try {
    await auth.changePassword({ ...form })
    changed.value = true
  } catch (error) {
    // The session was over before the request (refresh failed): log in again.
    if (!auth.isLoggedIn) {
      await navigateTo(loginLocation(route.fullPath))
      return
    }
    serverErrors.set(error)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="password-page">
    <a-result
      v-if="changed"
      status="success"
      title="Your password was changed"
      sub-title="All your other sessions were logged out: other devices and browsers have to log in again with the new password. You stay logged in here."
    >
      <template #extra>
        <LinkButton to="/me" type="primary">Back to my profile</LinkButton>
      </template>
    </a-result>

    <a-card v-else-if="auth.isLoggedIn">
      <a-typography-title :level="2">Change password</a-typography-title>
      <a-typography-paragraph type="secondary">
        After the change, you are logged out on all other devices. This one stays logged in.
      </a-typography-paragraph>

      <a-alert
        v-if="serverErrors.form.length > 0"
        type="error"
        show-icon
        :message="serverErrors.form.join(' ')"
        class="password-alert"
      />

      <a-form ref="formRef" name="change-password" layout="vertical" :model="form" :rules="rules" @finish="onSubmit">
        <!-- Lets password managers match the entry. -->
        <input type="text" name="username" :value="auth.user?.username" autocomplete="username" hidden />

        <a-form-item label="Current password" name="current_password" v-bind="serverErrors.itemProps('current_password')">
          <a-input-password v-model:value="form.current_password" autocomplete="current-password" :disabled="submitting" />
        </a-form-item>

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

        <div class="password-actions">
          <a-button type="primary" html-type="submit" :loading="submitting">Change password</a-button>
          <LinkButton to="/me" :disabled="submitting">Cancel</LinkButton>
        </div>
      </a-form>
    </a-card>

    <!-- Auth unknown (SSR, hydration, session being restored). -->
    <a-card v-else>
      <a-skeleton active :paragraph="{ rows: 5 }" />
    </a-card>
  </div>
</template>

<style scoped>
.password-page {
  max-width: 480px;
  margin: 0 auto;
}
.password-alert {
  margin-bottom: 16px;
}
.password-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
