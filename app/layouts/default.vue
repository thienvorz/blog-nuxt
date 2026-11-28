<template>
  <a-layout class="app-layout">
    <AppHeader />
    <a-layout-content class="app-content">
      <VerifyEmailBanner />
      <slot />
    </a-layout-content>
  </a-layout>
</template>

<style scoped>
.app-layout {
  min-height: 100vh;
}
.app-content {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: 24px 16px;
}
</style>
