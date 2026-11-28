<script setup lang="ts">
import type { Rule } from 'ant-design-vue/es/form'
import { message } from 'ant-design-vue'

// POST /api/v1/login. After login, back to ?redirect= (a path on this site
// only, utils/redirect.ts), otherwise the article list.
// ?password_reset=1: /reset-password just changed the password (and signed
// the user out everywhere), so the page says so.
definePageMeta({ middleware: 'guest' })

usePageSeo(() => ({ title: 'Log in', path: '/login', noindex: true }))

const auth = useAuthStore()
const route = useRoute()

const form = reactive({ email: '', password: '' })
const submitting = ref(false)
const serverErrors = useServerErrors(form, ['email', 'password'])

const rules: Record<string, Rule[]> = {
  email: [ruleFrom('Email', validateEmail)],
  password: [ruleFrom('Password', (value) => (value ? null : "can't be blank"))],
}

const passwordReset = computed(() => route.query.password_reset === '1')

// Keep ?redirect= when switching to the signup page.
const signupLink = computed(() => ({ path: '/signup', query: route.query.redirect ? { redirect: route.query.redirect } : {} }))

async function onSubmit() {
  submitting.value = true
  serverErrors.reset()
  try {
    await auth.login({ email: form.email.trim(), password: form.password })
    message.success(`Welcome back, ${auth.user?.username}!`)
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
      <a-typography-title :level="2">Log in</a-typography-title>

      <a-alert
        v-if="passwordReset && serverErrors.form.length === 0"
        type="success"
        show-icon
        message="Password changed. Log in with your new password."
        class="auth-alert"
      />

      <a-alert
        v-if="serverErrors.form.length > 0"
        type="error"
        show-icon
        :message="serverErrors.form.join(' ')"
        class="auth-alert"
      />

      <a-form name="login" layout="vertical" :model="form" :rules="rules" @finish="onSubmit">
        <a-form-item label="Email" name="email" v-bind="serverErrors.itemProps('email')">
          <a-input v-model:value="form.email" type="email" autocomplete="email" />
        </a-form-item>

        <a-form-item label="Password" name="password" v-bind="serverErrors.itemProps('password')">
          <a-input-password v-model:value="form.password" autocomplete="current-password" />
        </a-form-item>

        <p class="auth-forgot"><NuxtLink to="/forgot-password">Forgot your password?</NuxtLink></p>

        <a-button type="primary" html-type="submit" block :loading="submitting">Log in</a-button>
      </a-form>

      <p class="auth-switch">
        No account yet? <NuxtLink :to="signupLink">Sign up</NuxtLink>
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
.auth-forgot {
  margin: -12px 0 16px;
  text-align: right;
}
.auth-switch {
  margin: 16px 0 0;
  text-align: center;
}
</style>
