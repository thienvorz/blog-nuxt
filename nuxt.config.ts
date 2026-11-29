// https://nuxt.com/docs/api/configuration/nuxt-config
import { fileURLToPath } from 'node:url'

import { SECURITY_HEADERS } from './server/utils/security-headers'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  // Rails accepts the auth endpoints (login, signup, refresh, logout) only from
  // Origin http://localhost:5173 in development, so the dev server must run on
  // exactly that port. `npm run dev` passes --strictPort: if 5173 is taken it
  // fails instead of moving to another port (Nuxt's fallback range starts at
  // 3000, which is Rails itself).
  devServer: { host: 'localhost', port: 5173 },

  modules: [
    '@ant-design-vue/nuxt',
    // @ant-design-vue/nuxt adds 'ant-design-vue' to build.transpile, which
    // Nuxt also uses as the browser's optimizeDeps.exclude. In `nuxt dev` the
    // browser then loads Ant Design as ~600 separate modules (1,200+ requests
    // per page), enough for Chromium to fail with ERR_INSUFFICIENT_RESOURCES
    // and never hydrate. Keep it transpiled for the server only, so Vite
    // pre-bundles it for the browser.
    (_options, nuxt) => {
      nuxt.options.build.transpile = nuxt.options.build.transpile.map((entry) =>
        entry === 'ant-design-vue' ? ({ isServer }: { isServer?: boolean }) => (isServer ? 'ant-design-vue' : false) : entry,
      )
    },
    '@pinia/nuxt',
    '@vueuse/nuxt',
    'nitro-cloudflare-dev',
  ],

  vite: {
    optimizeDeps: {
      // Pre-bundled up front, so the first page load doesn't trigger a
      // "new dependencies found, reloading" cycle.
      include: [
        'ant-design-vue/es',
        '@ant-design/icons-vue',
        'markdown-it',
        'sanitize-html',
        'highlight.js/lib/core',
        '@vueuse/core',
      ],
    },
  },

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
      // in production builds (server/middleware/00.require-site-url.ts); development
      // falls back to the request's origin.
      siteUrl: '',
    },
  },

  // Anti-framing, nosniff, Referrer-Policy and Permissions-Policy on every
  // page and error page (server/utils/security-headers.ts).
  routeRules: {
    '/**': { headers: { ...SECURITY_HEADERS } },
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

  // Production builds (cloudflare_module) use our own Worker entry, which
  // streams /api/** and /rails/active_storage/** to Rails before Nitro and
  // hands everything else to it. Not in dev: `nuxt dev` has its own entry.
  $production: {
    nitro: {
      entry: fileURLToPath(new URL('./server/worker-entry.ts', import.meta.url)),
    },
  },

  typescript: {
    typeCheck: false, // run explicitly with `npm run typecheck`
  },
})
