<script setup lang="ts">
// Page titles: pages set their own title, shown as "<title> · DevBlog".
useHead({
  htmlAttrs: { lang: 'en' },
  titleTemplate: (title) => (title ? `${title} · DevBlog` : 'DevBlog'),
  link: [{ rel: 'icon', href: '/favicon.ico' }],
})
</script>

<template>
  <!-- AExtractStyle (from @ant-design-vue/nuxt, antd.extractStyle) collects
       Ant Design's CSS-in-JS styles during SSR and inlines them in <head>. -->
  <AExtractStyle>
    <!-- The theme (utils/theme.ts) for Ant Design and for useThemeVars(). -->
    <a-config-provider :theme="appTheme">
      <NuxtRouteAnnouncer />
      <NuxtLayout>
        <NuxtPage />
      </NuxtLayout>
    </a-config-provider>
  </AExtractStyle>
</template>
