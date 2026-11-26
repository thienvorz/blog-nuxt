<script setup lang="ts">
// The signed-in user's own account (from the session's user). Needs login:
// guests go to /login?redirect=/me. Step 5 adds editing (username, email,
// avatar), the password change and "log out everywhere".
//
// The server renders as a guest and never knows the user, so SSR and
// hydration show a skeleton; the account appears once the session is known.
definePageMeta({ middleware: 'auth' })

usePageSeo(() => ({ title: 'My profile', path: '/me', noindex: true }))

const auth = useAuthStore()
</script>

<template>
  <a-typography-title :level="2">My profile</a-typography-title>

  <a-card v-if="auth.isLoggedIn && auth.user">
    <div class="me">
      <UserAvatar :src="auth.user.avatar?.thumb" :name="auth.user.username" :size="96" />
      <a-descriptions :column="1" class="me-details">
        <a-descriptions-item label="Username">{{ auth.user.username }}</a-descriptions-item>
        <a-descriptions-item label="Email">{{ auth.user.email }}</a-descriptions-item>
        <a-descriptions-item label="Member since"><LocalTime :iso="auth.user.created_at" /></a-descriptions-item>
      </a-descriptions>
    </div>
  </a-card>

  <!-- Auth unknown (SSR, hydration, session being restored). -->
  <a-card v-else>
    <a-skeleton avatar active :paragraph="{ rows: 2 }" />
  </a-card>
</template>

<style scoped>
.me {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 24px;
}
.me-details {
  flex: 1;
  min-width: 240px;
}
</style>
