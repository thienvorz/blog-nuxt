# Deploying to Cloudflare Workers

The Nuxt app runs as one Cloudflare Worker (with static assets), **not** Pages.
The Rails API runs on Render (free instance) with Neon (PostgreSQL) and R2 (images).

```
browser ──► Worker blog-nuxt (Cloudflare) ──/api/**, /rails/active_storage/**──► Rails on Render ──► Neon / R2
            pages (SSR), static assets,                                         https://blog-api-gdvw.onrender.com
            proxy to Rails
```

| | |
| --- | --- |
| Live site | https://blog-nuxt.thienvovinpro123.workers.dev |
| Rails API (never called by browsers) | https://blog-api-gdvw.onrender.com |
| Worker name | `blog-nuxt` (wrangler.jsonc `name`; it is the first label of the workers.dev URL) |
| Cloudflare account subdomain | `thienvovinpro123` (dashboard: Workers & Pages → "Your subdomain") |

All commands are PowerShell, run in `D:\ROR\blog-nuxt`. The machine is low on memory: stop
`npm run dev` / `wrangler dev` before building or deploying.

## Configuration

### Environment variables (not secrets)

Both are public URLs, so they are plain vars in **`wrangler.jsonc` → `"vars"`**, checked into git:

| Variable | Value | Used for |
| --- | --- | --- |
| `NUXT_RAILS_URL` | `https://blog-api-gdvw.onrender.com` | Where the proxy sends `/api/**` and `/rails/active_storage/**` (runtime config `railsUrl`) |
| `NUXT_PUBLIC_SITE_URL` | `https://blog-nuxt.thienvovinpro123.workers.dev` | Canonical and Open Graph URLs (`public.siteUrl`). **Required**: without a valid value every request answers 500 |

- `wrangler.jsonc` is the only place to set them. `wrangler deploy` **replaces** variables added in the
  dashboard with the ones in the file (there is no `keep_vars`), so a dashboard edit is lost on the next deploy.
- Nuxt reads them per request (`useRuntimeConfig(event)`); on Workers, env vars don't exist outside a request.
- `npm run dev` doesn't use them (defaults in `nuxt.config.ts`: Rails on `http://localhost:3000`, site URL =
  request origin). `npm run preview` / `wrangler dev` read `.dev.vars` (copy `.dev.vars.example`), whose values
  override `wrangler.jsonc`. `--var NAME:value` on the `wrangler dev` command line overrides both.
- If the Worker is renamed or moves to a custom domain, update `NUXT_PUBLIC_SITE_URL` **and** `APP_ORIGIN` on Render.

### Secrets

The app has none today: it holds no API keys, and it never keeps the user's tokens (they only pass through
the proxy; SSR renders as a guest, see CLAUDE.md).
If one is ever needed:

```powershell
npx wrangler secret put SOME_NAME        # prompts for the value, deploys a new version at once
npx wrangler secret list
npx wrangler secret delete SOME_NAME
```

Secrets survive `wrangler deploy` (unlike dashboard vars). Vars and secrets share one namespace: never use the
same name for both (deploying a var with a secret's name silently replaces the secret). Locally, put secrets in
`.dev.vars` (git-ignored).

### Render (Rails) settings

Set in the Render dashboard → blog-api → **Environment**. After changing a variable choose **Save and deploy**
(or run **Manual Deploy** afterwards): with "Save only" the running service keeps the old values, even across sleeps.

| Variable | Value |
| --- | --- |
| `APP_ORIGIN` | `https://blog-nuxt.thienvovinpro123.workers.dev` |

- Rails accepts login, signup, refresh and logout only from these origins (exact scheme, host and port;
  comma-separated). It refuses to boot without it.
- To test the production build locally against Render (see below), add the preview origin **temporarily**:
  `https://blog-nuxt.thienvovinpro123.workers.dev,http://localhost:5173`. Remove it afterwards.
- **No host setting is needed.** Rails' `config.hosts` is not set in production
  (`config/environments/production.rb`), so there is no host authorization. If it is ever enabled (a change in
  the Rails repo), note that Rails checks `X-Forwarded-Host` too: the list would need both
  `blog-api-gdvw.onrender.com` and `blog-nuxt.thienvovinpro123.workers.dev`.
- `config.assume_ssl = true` (already set) lets Rails set the `Secure` refresh cookie behind the proxy.

## Why the Worker has its own entry point

`server/worker-entry.ts` replaces Nitro's `cloudflare_module` entry in production builds (`$production.nitro.entry`
in `nuxt.config.ts`). It does the same as Nitro's entry (static assets first, then Nuxt) with one addition:
`/api/**` and `/rails/active_storage/**` are proxied to Rails right there, before Nitro.

The reason: Nitro 2 runs every request through its Node.js emulation on Workers, which reads the whole request
body into memory and collects the whole response before sending it. The proxy should stream instead: uploads
(up to 5 MB) and images pass through as they arrive.

- The proxy itself is `server/utils/rails-proxy.ts` (plain fetch, unit-tested in `tests/server/rails-proxy.test.ts`).
  `server/middleware/rails-proxy.ts` uses the same function for `npm run dev` and for SSR's in-process
  `$fetch('/api/...')` calls (which never reach the Worker entry).
- What passes through: method, body, `Cookie`, `Origin`, `Authorization`; back: status, `Content-Type`,
  `Cache-Control`, `ETag`, every `Set-Cookie` (a `Domain` attribute would be removed), redirects (not followed;
  a `Location` on the Render host becomes relative). `Host` is the Render host; `X-Forwarded-Host` /
  `X-Forwarded-Proto` carry the frontend's (the site URL for SSR calls).
- The entry imports Nitro's internal `createHandler` (`nitropack/presets/cloudflare/runtime/_module-handler`).
  **When upgrading nitropack**, compare it with `node_modules/nitropack/dist/presets/cloudflare/runtime/cloudflare-module.mjs`.
  If Nitro ever streams on its own, the entry can go and the middleware alone is enough.

## Cold starts (Render free instance)

The free instance sleeps after 15 minutes without inbound traffic and takes about a minute to wake (38–43 s observed).

- **While it spins up, Render answers immediately with an HTML loading page.** Rails never sends HTML, so the
  proxy turns any `text/html` answer into **503** `{"errors":{"base":["The server is waking up, please retry in a moment."]}}`
  with `Retry-After: 30` (never cached).
- **Timeouts:** SSR calls give up after **15 s**, browser calls after **60 s** (waiting for response headers only),
  then **504** with the same message. `$api` doesn't retry 502/503/504 by itself.
- **Pages:** the list, article and profile pages answer **503** + `Retry-After` and show the `ServerWaking` panel
  ("The server is waking up, please retry in a moment.", a Retry now button). After hydration it retries every
  10 s, at most 12 times in a row (~2 minutes).

### Keep-awake cron (optional)

`wrangler.jsonc` → `"triggers": { "crons": ["*/14 * * * *"] }` runs the Worker's scheduled handler every 14
minutes (UTC; never more than 14 minutes apart). `server/plugins/keep-awake.ts` then calls `GET /up` on Rails and
logs `[keep-awake] */14 * * * *: GET https://blog-api-gdvw.onrender.com/up → 200 in … ms`.

- **Cost:** Render gives each workspace 750 free instance hours per month. Kept awake around the clock, this
  service uses ~720–744 of them. When the hours run out, Render suspends **all** free services of the workspace
  until the next month. `/up` doesn't touch the database, so Neon still suspends when idle. Cloudflare's free plan
  allows 5 cron triggers per account; this is one.
- **Turn it off:** set `"crons": []` in `wrangler.jsonc` and `npm run deploy`. Keep the key: if `"triggers"` is
  missing, `wrangler deploy` leaves the existing trigger running. (Dashboard → blog-nuxt → Settings → Trigger
  events → delete also works, until the next deploy re-adds it.)
- **Turn it on again:** restore `["*/14 * * * *"]` and deploy. Changes can take up to 15 minutes to apply.
- **Test locally:** with `wrangler dev` running (below):
  `curl.exe "http://localhost:5173/cdn-cgi/local/scheduled?cron=*/14+*+*+*+*"`, then look for the `[keep-awake]`
  line in the wrangler output.

## First deploy (done on 2026-11-27, kept for reference)

1. `npx wrangler login`, then `npx wrangler whoami` must show the account
   (`Thienvovinpro123@gmail.com's Account`). The login is stored in
   `%APPDATA%\xdg.config\.wrangler\config\default.toml`; a shell that can't see that file says "not authenticated".
2. `npm run deploy` (build + `wrangler deploy`). The end of the output shows the URL, the cron and the version:
   ```
   Uploaded blog-nuxt (…)
   Deployed blog-nuxt triggers (…)
     https://blog-nuxt.thienvovinpro123.workers.dev
     schedule: */14 * * * *
   Current Version ID: …
   ```
   The workers.dev URL is `<Worker name>.<account subdomain>.workers.dev`. If you don't know the subdomain yet,
   deploy once (every page answers 500 until `NUXT_PUBLIC_SITE_URL` is set), then set the var and deploy again.
3. Set `APP_ORIGIN` on Render to the URL (Save and deploy).
4. Run the smoke test below. `error code: 1042` from the workers.dev URL means no Worker is deployed there
   (`npx wrangler deployments list --name blog-nuxt` then says "This Worker does not exist on your account").

## Testing the production build locally against Render

```powershell
npm run build
npx wrangler dev --port 5173 --var NUXT_RAILS_URL:https://blog-api-gdvw.onrender.com
```

Open http://localhost:5173 (not 127.0.0.1). Requires `http://localhost:5173` in `APP_ORIGIN` on Render (see
above). `NUXT_PUBLIC_SITE_URL` comes from `.dev.vars` (`http://localhost:5173`). The browser accepts Rails'
`Secure` cookie on `http://localhost`. Production has no demo accounts: sign up, or use a test account.

## Automatic deploys (Workers Builds)

**Every push to `master` on GitHub deploys to production.** Cloudflare's Git integration (Workers Builds)
clones the repo, installs dependencies (from `package-lock.json`, Node from `.node-version`), runs the build
command and then the deploy command. If the typecheck, a test or the build fails, nothing is deployed and the
live version stays. Pushes to other branches build nothing.

Workflow: work on a branch, merge into `master`, `git push`. Watch the build in the dashboard: Workers & Pages →
blog-nuxt → **Deployments** (build logs are kept 90 days).

Settings (dashboard → Workers & Pages → blog-nuxt → Settings → **Builds**):

| Setting | Value |
| --- | --- |
| Git repository | the GitHub repo of this project |
| Production branch (Branch control) | `master` |
| Enable Preview Builds (Branch control) | **off** |
| Build command | `npm run typecheck && npm test && npm run build` |
| Deploy command | `npx wrangler deploy` (the default; uses the Wrangler version from `package.json`) |
| Root directory | empty (repo root) |
| Build variables and secrets | none |
| API token | the one Cloudflare creates when connecting |

- The Worker name in the dashboard must equal `name` in `wrangler.jsonc` (`blog-nuxt`), or the build fails.
- Runtime vars and the cron still come from `wrangler.jsonc` (applied by `wrangler deploy`); build variables
  are not visible at runtime. Don't add runtime vars in the dashboard: the next deploy removes them.
- Preview builds are off on purpose: a preview URL is another origin, which Rails refuses for login
  (`APP_ORIGIN`), and every branch push would spend build minutes.
- Free plan: 3,000 build minutes per month, one build at a time, 20-minute timeout, 8 GB memory.
- No path filters: a push that only changes docs also builds and deploys (harmless, it's the same code).

## Redeploying

Normally: push to `master` (above). By hand, from your machine (deploys your **working copy**, which may differ
from `master`; the next push to `master` replaces it):

```powershell
npm test; npm run typecheck
npm run deploy
```

- Every deploy uploads a new version and makes it live at once; the cron and vars come from `wrangler.jsonc`.
- Changing a var = edit `wrangler.jsonc` and deploy.
- The upload is ~1 MiB gzipped (free plan limit: 3 MiB); the server bundle is not minified on purpose
  (`nitro.minify: false`, see MIGRATION.md "Memory"). `npx wrangler deploy --dry-run` after a build shows the size.

## Rollback

```powershell
npx wrangler deployments list --name blog-nuxt     # what is live, and since when
npx wrangler versions list --name blog-nuxt        # the 10 most recent versions with their IDs
npx wrangler rollback <version-id> --name blog-nuxt -m "why"
```

`wrangler rollback` without an ID goes back to the previous version (it asks for confirmation). A version
includes its code and vars, so a rollback also restores the vars it was deployed with. Dashboard alternative:
Workers & Pages → blog-nuxt → Deployments → the version's menu → Rollback. The next push to `master` (or
`npm run deploy`) makes the current code live again, so fix or revert the bad commit on `master` too.

## Logs

```powershell
npx wrangler tail blog-nuxt --format pretty                    # live: requests, console.log, errors
npx wrangler tail blog-nuxt --format pretty --status error     # failed invocations only
npx wrangler tail blog-nuxt --format pretty --search keep-awake   # console messages containing the text
npx wrangler tail blog-nuxt --format pretty --method POST
```

Our log lines start with `[rails-proxy]` (Rails unreachable, timeouts, Render's loading page), `[keep-awake]`
(cron pings) and `[config]` (missing `NUXT_PUBLIC_SITE_URL`). `observability.enabled` in `wrangler.jsonc` also
keeps them in the dashboard: Workers & Pages → blog-nuxt → **Logs**. Rails' own logs are in the Render dashboard.

## Smoke test after a deploy

1. `/` redirects to `/articles`; view-source shows the articles, canonical and `og:url` on the live host.
2. Sign up or log in, reload: still logged in (the refresh cookie is on the Worker's host, `Path=/api/v1/auth`, `Secure`).
3. Create an article with a cover image and a code block: cover on the detail page, thumbnail in the list,
   highlighted code; view-source has the body and `og:image`.
4. Edit (replace/remove the cover), like (reload: still liked), comment, delete the comment, upload an avatar.
5. Header search suggestions, Enter → results page with highlights.
6. A private window: logged out; a private article answers 404.
7. Delete the test article. Within 14 minutes `wrangler tail` shows a `[keep-awake] … → 200` line.
8. `curl.exe -sI https://<site>/articles` shows `content-security-policy` with a `'nonce-…'` (new on every
   request) and `x-frame-options: SAMEORIGIN`; the browser console shows no "violates the following Content
   Security Policy" errors on an article, the editor and the profile form.

## Known issues

- **Deleted images stay reachable for a while:** Render's edge cache (`x-cache: hit`) keeps serving
  `/rails/active_storage/...` responses (`public, immutable`) after Rails has purged the file. The URLs are
  signed and unguessable. Changing that needs Render's cache settings or a Rails change.
- **Removing a user:** the API can't delete accounts. Remove the avatar and articles in the app first (Rails
  deletes the files from R2), then delete the rows in Neon's SQL editor (fix `likes_count` / `comments_count`,
  delete comments, likes, refresh tokens, then the user), or use `bin/rails console` where Rails runs.
- **Free plan limits:** Workers Free allows 100,000 requests per day and 10 ms CPU per request.
