<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { message } from 'ant-design-vue'

// POST /api/v1/signup (201 + session). The rules mirror the User model
// (utils/auth-rules.ts); uniqueness of username and email can only be checked
// by the API, whose 422 errors appear under the same fields.
definePageMeta({ middleware: 'guest' })

usePageSeo(() => ({ title: 'Sign up', path: '/signup', noindex: true }))

const FIELDS = ['username', 'email', 'password', 'password_confirmation'] as const

const auth = useAuthStore()
const route = useRoute()

const formRef = ref<FormInstance>()
const form = reactive({ username: '', email: '', password: '', password_confirmation: '' })
const submitting = ref(false)
const serverErrors = useServerErrors(form, FIELDS)

const rules: Record<string, Rule[]> = {
  username: [ruleFrom('Username', validateUsername)],
  email: [ruleFrom('Email', validateEmail)],
  password: [ruleFrom('Password', validateNewPassword)],
  password_confirmation: [
    ruleFrom('Password confirmation', (value) => validateConfirmation(value, form.password)),
  ],
}

// A changed password re-checks a confirmation that was already typed.
watch(
  () => form.password,
  () => {
    if (form.password_confirmation) formRef.value?.validateFields(['password_confirmation']).catch(() => {})
  },
)

const loginLink = computed(() => ({ path: '/login', query: route.query.redirect ? { redirect: route.query.redirect } : {} }))

async function onSubmit() {
  submitting.value = true
  serverErrors.reset()
  try {
    await auth.signup({
      username: form.username.trim(),
      email: form.email.trim(),
      password: form.password,
      password_confirmation: form.password_confirmation,
    })
    message.success(`Welcome to DevBlog, ${auth.user?.username}!`)
    await navigateTo(safeRedirect(route.query.redirect), { replace: true })
  } catch (error) {
    serverErrors.set(error)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="auth-page">
    <a-card>
      <a-typography-title :level="2">Sign up</a-typography-title>

      <a-alert
        v-if="serverErrors.form.length > 0"
        type="error"
        show-icon
        :message="serverErrors.form.join(' ')"
        class="auth-alert"
      />

      <a-form ref="formRef" name="signup" layout="vertical" :model="form" :rules="rules" @finish="onSubmit">
        <a-form-item
          label="Username"
          name="username"
          extra="3–30 characters: letters, digits and underscores."
          v-bind="serverErrors.itemProps('username')"
        >
          <a-input v-model:value="form.username" autocomplete="username" :maxlength="USERNAME_MAX" />
        </a-form-item>

        <a-form-item label="Email" name="email" v-bind="serverErrors.itemProps('email')">
          <a-input v-model:value="form.email" type="email" autocomplete="email" />
        </a-form-item>

        <a-form-item
          label="Password"
          name="password"
          :extra="`At least ${PASSWORD_MIN} characters.`"
          v-bind="serverErrors.itemProps('password')"
        >
          <a-input-password v-model:value="form.password" autocomplete="new-password" />
        </a-form-item>

        <a-form-item
          label="Password confirmation"
          name="password_confirmation"
          v-bind="serverErrors.itemProps('password_confirmation')"
        >
          <a-input-password v-model:value="form.password_confirmation" autocomplete="new-password" />
        </a-form-item>

        <a-button type="primary" html-type="submit" block :loading="submitting">Create account</a-button>
      </a-form>

      <p class="auth-switch">
        Already have an account? <NuxtLink :to="loginLink">Log in</NuxtLink>
      </p>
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
</style>
