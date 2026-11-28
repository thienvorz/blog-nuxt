<script setup lang="ts">
import { SearchOutlined } from '@ant-design/icons-vue'
import { message } from 'ant-design-vue'

// The site header: brand, main menu and the account area.
//
// The account area depends on login, which is unknown during SSR and
// hydration. Until auth.isKnown it renders a fixed-size empty placeholder,
// identical on server and client, so hydration never mismatches and the
// header does not jump when the buttons appear. Guests get "Log in" /
// "Sign up"; users get their avatar and name with a menu.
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

const loggingOut = ref(false)

async function logout() {
  if (loggingOut.value) return
  loggingOut.value = true
  try {
    const ok = await auth.logout()
    if (ok) message.success('You are logged out.')
    else message.warning('Logged out on this device, but the server could not be reached.')
    await navigateTo('/')
  } finally {
    loggingOut.value = false
  }
}

function onMenuClick({ key }: { key: string | number }) {
  if (key === 'logout') logout()
}
</script>

<template>
  <a-layout-header class="app-header">
    <NuxtLink to="/articles" class="app-name">DevBlog</NuxtLink>

    <!-- disabled-overflow: the responsive "…" collapse measures the menu
         with a ResizeObserver, which can re-render it while it is still
         hydrating (Vue then crashes with "reading 'nodeType'" and client
         navigation breaks). One item never needs to collapse. -->
    <a-menu theme="dark" mode="horizontal" :selected-keys="selectedKeys" disabled-overflow class="app-menu">
      <a-menu-item key="articles">
        <NuxtLink to="/articles">Articles</NuxtLink>
      </a-menu-item>
    </a-menu>

    <!-- Wide screens: the search box. Phones: an icon to /articles, which
         has its own search input. (CSS only, so SSR = client.) -->
    <HeaderSearch class="app-search" />
    <NuxtLink to="/articles" class="app-search-link" aria-label="Search articles">
      <SearchOutlined />
    </NuxtLink>

    <div class="app-user">
      <template v-if="auth.status === 'guest'">
        <LinkButton :to="{ path: '/login', query: loginQuery }" ghost>Log in</LinkButton>
        <LinkButton :to="{ path: '/signup', query: loginQuery }" type="primary">Sign up</LinkButton>
      </template>

      <a-dropdown v-else-if="auth.isLoggedIn && auth.user" :trigger="['click']" placement="bottomRight">
        <button type="button" class="app-user-button" :aria-label="`Account menu for ${auth.user.username}`">
          <UserAvatar :src="auth.user.avatar?.tiny" :name="auth.user.username" :size="32" />
          <span class="app-user-name">{{ auth.user.username }}</span>
        </button>
        <template #overlay>
          <a-menu @click="onMenuClick">
            <a-menu-item key="new-article">
              <NuxtLink to="/articles/new">New article</NuxtLink>
            </a-menu-item>
            <a-menu-item key="saved">
              <NuxtLink to="/me/bookmarks">Saved articles</NuxtLink>
            </a-menu-item>
            <a-menu-item key="me">
              <NuxtLink to="/me">My profile</NuxtLink>
            </a-menu-item>
            <a-menu-item key="public-profile">
              <NuxtLink :to="profilePath(auth.user.username)">Public profile</NuxtLink>
            </a-menu-item>
            <a-menu-item key="password">
              <NuxtLink to="/me/password">Change password</NuxtLink>
            </a-menu-item>
            <a-menu-divider />
            <a-menu-item key="logout" :disabled="loggingOut">Log out</a-menu-item>
          </a-menu>
        </template>
      </a-dropdown>

      <!-- auth.status === 'unknown' (SSR, hydration): reserve the space. -->
      <div v-else class="app-user-pending" aria-hidden="true" />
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
  min-width: 0;
}
.app-search-link {
  display: none;
  color: #fff;
  font-size: 18px;
}
@media (max-width: 720px) {
  .app-search {
    display: none;
  }
  .app-search-link {
    display: inline-flex;
  }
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
.app-user-button {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 220px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: #fff;
  font: inherit;
  line-height: 1;
  cursor: pointer;
}
.app-user-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 480px) {
  .app-user-name {
    display: none; /* the avatar alone on phones */
  }
}
</style>
