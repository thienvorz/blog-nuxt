# CLAUDE.md

Nuxt 4 SSR frontend (Ant Design Vue, Pinia, TypeScript) for the Rails JSON API in
`D:\ROR\blog`, deployed to Cloudflare Workers (Nitro preset `cloudflare_module`).
The browser only talks to this origin: `server/middleware/rails-proxy.ts` forwards
`/api/**` and `/rails/active_storage/**` to Rails (`NUXT_RAILS_URL`).

**Read `MIGRATION.md` first.** It has the API contract, the architecture decisions,
what is built, the status of each step and the known gotchas. **`DEPLOY.md`** covers
production: vars, Render's `APP_ORIGIN`, the custom Worker entry, cron, rollback and logs.

## Permanent rules
- **User content is rendered only through `renderMarkdown` / `MarkdownContent`. Never use
  `v-html` anywhere else.** `app/utils/markdown.ts` is the only code that produces HTML from
  user content, and `app/components/MarkdownContent.vue` is the only `v-html`. Excerpts,
  comments, names and titles are rendered as text. Changes to either file need the XSS tests in
  `tests/markdown/` to pass, plus new tests for new behavior.
- **Don't modify `D:\ROR\blog`** (the Rails API). Read it for the contract. If the API needs
  a change, stop and write a separate prompt for it instead.
- **blog-ui (`D:\ROR\blog-ui`) is retired. Don't read it or use it as a reference.** Build
  features from the Rails API contract.
- **SSR renders as an anonymous visitor only.** The server never holds the user's access token.
  The access token lives only in memory (Pinia), never in localStorage or a readable cookie.
  Login-dependent UI must render identically on server and client until auth is known.
- **Absolute URLs** (canonical, Open Graph) come only from `NUXT_PUBLIC_SITE_URL`
  (`useSiteUrl()`), never from the Host header.

## Environment
Windows with PowerShell, Node.js 24+. Use PowerShell syntax for commands you give the user.
Rails runs on `localhost:3000` (the user starts it). The dev server must run on exactly
`http://localhost:5173`: that is the only Origin Rails accepts in development.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on http://localhost:5173 (`--strictPort`) |
| `npm run typecheck` | `nuxt typecheck` |
| `npm test` | Vitest. Run it from PowerShell: from Git Bash the lowercase `d:` drive breaks it |
| `npm run preview` | Production build in the local Workers runtime (`wrangler dev --port 5173`, vars from `.dev.vars`) |
| `npm run deploy` | Build and `wrangler deploy` by hand. A push to `master` on GitHub deploys automatically (Workers Builds, see `DEPLOY.md`) |

Run `npm run typecheck` and `npm test` after every change. The machine is low on memory:
stop dev servers before `npm run build` / `npm run preview`.
