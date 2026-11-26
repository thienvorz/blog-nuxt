<script setup lang="ts">
// Avatar + username, both linking to the user's public profile.
withDefaults(
  defineProps<{
    username: string
    avatarUrl?: string | null
    size?: number
  }>(),
  { avatarUrl: null, size: 24 },
)
</script>

<template>
  <NuxtLink :to="profilePath(username)" class="user-chip">
    <UserAvatar :src="avatarUrl" :name="username" :size="size" />
    <span class="user-chip__name">{{ username }}</span>
  </NuxtLink>
</template>

<style scoped>
.user-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  vertical-align: middle;
}
.user-chip__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
