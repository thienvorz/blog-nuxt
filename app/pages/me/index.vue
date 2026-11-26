<script setup lang="ts">
import { message } from 'ant-design-vue'

// The signed-in user's own account: edit the profile (ProfileForm), links to
// the public profile and the password change, and "log out everywhere".
// Needs login: guests go to /login?redirect=/me.
//
// The server renders as a guest and never knows the user, so SSR and
// hydration show a skeleton; the forms appear once the session is known.
definePageMeta({ middleware: 'auth' })

usePageSeo(() => ({ title: 'My profile', path: '/me', noindex: true }))

const auth = useAuthStore()

const loggingOutEverywhere = ref(false)

// DELETE /api/v1/auth/sessions: this device is logged out too.
async function logoutEverywhere() {
  loggingOutEverywhere.value = true
  try {
    await auth.logoutEverywhere()
    message.success('You are logged out on every device.')
    await navigateTo('/')
  } catch (error) {
    message.error(toApiError(error).message)
    // The session was already over (refresh failed): the user is a guest now.
    if (!auth.isLoggedIn) await navigateTo('/login')
  } finally {
    loggingOutEverywhere.value = false
  }
}
</script>

<template>
  <a-typography-title :level="2">My profile</a-typography-title>

  <template v-if="auth.isLoggedIn && auth.user">
    <a-card title="Profile" class="me-card">
      <template #extra>
        <NuxtLink :to="profilePath(auth.user.username)">View public profile</NuxtLink>
      </template>
      <!-- Keyed by id: a different user (login in another tab) starts a fresh form. -->
      <ProfileForm :key="auth.user.id" :user="auth.user" />
      <a-typography-text type="secondary" class="me-since">
        Member since <LocalTime :iso="auth.user.created_at" />
      </a-typography-text>
    </a-card>

    <a-card title="Security" class="me-card">
      <div class="me-security">
        <div>
          <a-typography-text strong>Password</a-typography-text>
          <div><a-typography-text type="secondary">Changing it logs you out on all other devices.</a-typography-text></div>
        </div>
        <LinkButton to="/me/password">Change password</LinkButton>
      </div>
      <a-divider />
      <div class="me-security">
        <div>
          <a-typography-text strong>Sessions</a-typography-text>
          <div><a-typography-text type="secondary">Log out on every device, including this one.</a-typography-text></div>
        </div>
        <a-popconfirm
          title="Log out everywhere?"
          description="Every device, this one included, has to log in again."
          ok-text="Log out everywhere"
          :ok-button-props="{ danger: true, loading: loggingOutEverywhere }"
          placement="bottomRight"
          @confirm="logoutEverywhere"
        >
          <a-button danger :loading="loggingOutEverywhere">Log out everywhere</a-button>
        </a-popconfirm>
      </div>
    </a-card>
  </template>

  <!-- Auth unknown (SSR, hydration, session being restored). -->
  <a-card v-else>
    <a-skeleton avatar active :paragraph="{ rows: 4 }" />
  </a-card>
</template>

<style scoped>
.me-card {
  margin-bottom: 24px;
}
.me-since {
  display: block;
  margin-top: 16px;
  font-size: 12px;
}
.me-security {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
</style>
