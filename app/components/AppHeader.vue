<script setup lang="ts">
// The site header: brand, main menu and the account area.
//
// The account area (and "New article") depends on login, which is unknown
// during SSR and hydration. Until auth.isKnown it renders a fixed-size empty
// placeholder, identical on server and client, so hydration never mismatches
// and the header does not jump when the buttons appear.
const auth = useAuthStore()
const route = useRoute()

// Highlight the menu item for the current page.
const selectedKeys = computed(() => {
  if (route.path === '/articles/new') return ['new']
  if (route.path === '/articles' || route.path.startsWith('/articles/')) return ['articles']
  return []
})

// After login, come back to the page the visitor was on.
const loginQuery = computed(() =>
  route.path === '/login' || route.path === '/signup' ? route.query : { redirect: route.fullPath },
)
</script>

<template>
  <a-layout-header class="app-header">
    <NuxtLink to="/articles" class="app-name">DevBlog</NuxtLink>

    <a-menu theme="dark" mode="horizontal" :selected-keys="selectedKeys" class="app-menu">
      <a-menu-item key="articles">
        <NuxtLink to="/articles">Articles</NuxtLink>
      </a-menu-item>
    </a-menu>

    <div class="app-user">
      <template v-if="auth.status === 'guest'">
        <LinkButton :to="{ path: '/login', query: loginQuery }" ghost>Log in</LinkButton>
        <LinkButton :to="{ path: '/signup', query: loginQuery }" type="primary">Sign up</LinkButton>
      </template>
      <!-- auth.status === 'unknown' (SSR, hydration): reserve the space. -->
      <div v-else-if="!auth.isKnown" class="app-user-pending" aria-hidden="true" />
    </div>
  </a-layout-header>
</template>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 0 16px;
}
.app-name {
  color: #fff;
  font-size: 20px;
  font-weight: 600;
  white-space: nowrap;
}
.app-menu {
  flex: 1;
  min-width: 0; /* lets the menu collapse into "..." on narrow screens */
}
.app-user {
  display: flex;
  align-items: center;
  gap: 12px;
}
.app-user-pending {
  width: 170px; /* about the width of "Log in" + "Sign up" */
  height: 32px;
}
</style>
