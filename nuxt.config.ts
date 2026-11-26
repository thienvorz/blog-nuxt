// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  // Rails accepts the auth endpoints (login, signup, refresh, logout) only from
  // Origin http://localhost:5173 in development, so the dev server must run on
  // exactly that port. `npm run dev` passes --strictPort: if 5173 is taken it
  // fails instead of moving to another port (Nuxt's fallback range starts at
  // 3000, which is Rails itself).
  devServer: { host: 'localhost', port: 5173 },

  modules: ['@ant-design-vue/nuxt', '@pinia/nuxt', 'nitro-cloudflare-dev'],

  // Ant Design Vue through its official module: components are auto-imported
  // as <a-button> etc. `extractStyle` inlines the CSS-in-JS styles into the
  // server-rendered HTML (see <AExtractStyle> in app.vue), so SSR pages are
  // styled before hydration. Icons are imported explicitly where used.
  antd: { extractStyle: true, icons: false },
  css: ['ant-design-vue/dist/reset.css', '~/assets/css/main.css'],

  runtimeConfig: {
    // Server only. Where the Rails API runs; the proxy in
    // server/middleware/rails-proxy.ts forwards /api/** and
    // /rails/active_storage/** there. Override with NUXT_RAILS_URL.
    railsUrl: 'http://localhost:3000',
    public: {
      // The site's public origin, e.g. https://blog.example.com, for absolute
      // URLs in canonical and Open Graph tags. NUXT_PUBLIC_SITE_URL. Required
      // in production builds (server/plugins/require-site-url.ts); development
      // falls back to the request's origin.
      siteUrl: '',
    },
  },

  nitro: {
    // Cloudflare Workers (module syntax) with static assets. The generated
    // wrangler.json in .output points `main` at the server bundle and `assets`
    // at .output/public; it is merged with ./wrangler.jsonc.
    preset: 'cloudflare_module',
    // Nitro minifies the server bundle with terser in one worker thread per
    // CPU core, each holding a copy of the large SSR bundle (Ant Design). That
    // runs this machine out of memory and crashes `nuxt build`. Unminified is
    // fine for Workers: the size limit applies to the compressed upload
    // (`npx wrangler deploy --dry-run` prints it).
    minify: false,
    cloudflare: {
      deployConfig: true,
      nodeCompat: true,
    },
  },

  typescript: {
    typeCheck: false, // run explicitly with `npm run typecheck`
  },
})
