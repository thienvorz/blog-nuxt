# Migration handoff: Nuxt blog on Cloudflare Workers

Nuxt 4 SSR frontend for the Rails JSON API in `D:\ROR\blog` (read-only for us).
Steps 1–6, search, likes, slug URLs, bookmarks, comment replies/editing and email verification + password reset done
(replies: branch `feature/comment-replies`; verification/reset: branch `feature/password-reset-email-verification`; both
not pushed, and their Rails sides are not deployed yet). **Deployed** to
https://blog-nuxt.thienvovinpro123.workers.dev, Rails on Render: see `DEPLOY.md`. New features are built from
scratch against the API. If the API needs a change: stop and write a separate prompt.

## API contract (all under `/api/v1`, same origin via the proxy)

Errors: always `{ "errors": { "<field>|base": ["msg", ...] } }`. 401 = missing/expired/revoked
token (`WWW-Authenticate: Bearer`), 403 = not allowed (or bad Origin; `email_verification` = unverified email on
create), 404 = not found (also someone else's private article), 422 = validation, 400 = missing param / NUL byte,
429 = rate limited (`base: Too many requests: try again later` + `Retry-After` in seconds, an upper bound).

| Method | Path | Auth | Body → Response |
| --- | --- | --- | --- |
| POST | `/signup` | Origin | `{user:{username,email,password,password_confirmation}}` → 201 Session |
| POST | `/login` | Origin | `{email,password}` (top level) → 200 Session; 401 `base: Invalid email or password` |
| POST | `/auth/refresh` | cookie, Origin | no body → 200 Session + rotated cookie; 401 = session over |
| DELETE | `/auth/logout` | cookie, Origin | → always 204, clears cookie |
| DELETE | `/auth/sessions` | Bearer | log out everywhere → 204 |
| GET / PATCH | `/me` | Bearer | User / multipart `user[username,email,avatar,remove_avatar]` → User. A new email → `email_verified_at: null` again and a verification email to the new address |
| POST | `/me/email_verification` | Bearer | no body → 202 `{message}` (verification email sent again); 422 `email: is already verified`; 429 (3/h per user, 20/15 min per IP) |
| POST | `/email/verify` | – | `{token}` → 204; 422 `token: is invalid or has expired` (also used, or for an older address); 400 `token` missing. Sessions untouched |
| POST | `/password/forgot` | – | `{email}` → **always** 202 `{message}` (same for unknown emails); 400 only when `email` is missing; 429 (3/h per email, 20/15 min per IP) |
| POST | `/password/reset` | – | `{token,password,password_confirmation}` → 204, **revokes every session** (all access tokens and refresh cookies) and marks the email verified; 422 `token` (invalid/expired/used) or `password`/`password_confirmation` (the token stays usable); 429 (10/15 min per IP) |
| PATCH | `/me/password` | Bearer | `{current_password,password,password_confirmation}` (top level) → 200 Session; 422 `current_password: is incorrect` |
| GET | `/users/:username` | – | `?page&per_page` → `{user: PublicUser, articles: ListItem[], meta}` (public articles only; case-insensitive) |
| GET | `/articles` | optional | `?page&per_page&q` → `{articles: ListItem[], meta}` (public + your own private; never archived). With `q`: full-text search, see below |
| GET | `/articles/:id` | optional | → Article (raw Markdown `body`). `:id` = `5` or `5-<slug>` (see **Slugs**) |
| POST / PATCH | `/articles(/:id)` | Bearer | multipart `article[title,body,status,cover_image,remove_cover_image]` → 201/200 Article; 403 not author; POST: 403 `email_verification` when the email isn't verified (after 401/404) |
| DELETE | `/articles/:id` | Bearer | → 204; 403 not author |
| POST | `/article_images` | Bearer | multipart `image` (JPEG/PNG/WebP, ≤5 MB) → 201 `{url}`: relative `/rails/active_storage/representations/proxy/…/image.<ext>` (≤1600×1600, never expires) for `![alt](url)` in a body; 422 `image`, 400 missing, 403 `email_verification`, 429 (60/h per user). Saving an article attaches the uploads its body uses (max 20 images, else 422 `body`); unused uploads stay on the server (Rails README "Images in article bodies", "Known limitations") |
| GET | `/articles/:id/comments` | optional | → `{comments: CommentThread[]}`: top-level comments, each with `replies` (one level), both oldest first. The article's author also sees non-public ones. A placeholder is listed only while it has replies you can see |
| POST | `/articles/:id/comments` | Bearer | `{comment:{body,status,commenter?,parent_id?}}` → 201 Comment. With `parent_id` a reply; a reply to a reply joins the top-level thread (`parent_id` = the top-level id, `reply_to` = the answered user). 404 `comment` = parent gone/hidden, 422 `parent: has been deleted` = parent is a placeholder; 403 `email_verification` when the email isn't verified (after 401/404) |
| PATCH | `/articles/:id/comments/:cid` | Bearer | `{comment:{body}}` → 200 Comment (no `replies`); the comment's author only (403 otherwise, the article's author too); sets `edited_at` only when the text changes; 422 `base` for a placeholder |
| DELETE | `/articles/:id/comments/:cid` | Bearer | the comment's author **or** the article's author (else 403) → 204. With replies it becomes a placeholder; deleting the last reply under a placeholder removes the placeholder too; deleting a placeholder again changes nothing |
| POST / DELETE | `/articles/:id/like` | Bearer | no body → 200 `{liked, likes_count}`; idempotent; 404 = article you can't see (also your own private/archived) |
| POST / DELETE | `/articles/:id/bookmark` | Bearer | no body → 200 `{bookmarked, bookmarked_at}` (`null` after DELETE); idempotent, re-saving keeps the first `bookmarked_at`; 404 = article you can't see |
| GET | `/me/bookmarks` | Bearer | `?page&per_page` → `{articles: (ListItem + bookmarked_at)[], meta}`, newest saved first |
| GET | `/me/article_states?article_ids=1,2,3` | Bearer | → `{liked_article_ids, bookmarked_article_ids}` (request order, no duplicates; unknown/invisible ids left out; max 100 distinct ids, else 400; `article_ids=` → `[]`). The frontend's only per-page state fetch |
| GET | `/me/likes?article_ids=1,2,3` | Bearer | → `{liked_article_ids}`, same rules. Still works; no longer used by the frontend |

Shapes (see `app/types/`, they mirror the serializers):
- Session `{ access_token, expires_in: 900, user: User }`
- User `{ id, username, email, avatar, email_verified_at, created_at }`; only the owner ever gets the email.
  `email_verified_at`: ISO time or `null` = not verified (new signups, and after an email change; users from before the
  feature are verified).
- PublicUser `{ id, username, avatar, created_at }`, ArticleAuthor `{ id, username, avatar }`.
- `avatar`: `{ thumb (128²), tiny (40²) } | null`.
- Article `{ id, title, slug, path_param, body, status, user_id, author, cover_image, likes_count, comments_count, liked_by_me, created_at, updated_at }`;
  the ListItem has `excerpt` instead of `body`. `path_param` = `"<id>-<slug>"`.
- `cover_image`: `{ card (800×450 crop), detail (≤1600×900) } | null`.
- Comment `{ id, article_id, parent_id, commenter, author: {id, username, avatar_url}|null, reply_to: {id, username}|null, body, status, deleted, edited_at, created_at, updated_at }`.
  `parent_id`/`reply_to` are null for top-level comments; `reply_to` is set for a reply to a reply (null again if that
  user is deleted). A placeholder has `deleted: true`, `body: null`. Use `edited_at` (not `updated_at`, which a soft
  delete moves too) for "edited". CommentThread = Comment + `replies: Comment[]` (top-level comments in GET only).
  Comment ids in URLs are plain ids (`7abc`, `07` → 404).
- `status`: `public | private | archived`. Image URLs are relative `/rails/active_storage/...` paths.

**Likes** (Rails README "Likes"): one like per user and article. Like/unlike are idempotent (send the
state you want) and answer the current total, other users' likes included. `comments_count` counts
**public comments and replies, not placeholders** (the article's author sees the same number). `liked_by_me` is always `false`
for guests, so it is `false` in everything SSR renders; the frontend takes the liked state from
`GET /me/article_states` instead. Deleting a user or an article deletes its likes.

**Bookmarks** (Rails README "Bookmarks"): "save for later", **private**: no count, no `bookmarked_by_me` in article
JSON, other users never see them. SSR stays guest; the icon state comes from `/me/article_states`, the bookmark
responses and the Saved list. `/me/bookmarks` leaves out articles another author made private/archived (the bookmark is
kept and returns if the article is public again; removing it meanwhile is a 404); your own private/archived articles
stay. DELETE removes the row, so saving again later is a new bookmark with a new `bookmarked_at`. Deleting a user or an
article deletes its bookmarks.

**Email verification and password reset** (Rails README "Email verification and password reset", "Email delivery";
frontend: "Email verification and password reset" under "What's built"):
- Emails link to the frontend: `/verify-email?token=…` (24 h) and `/reset-password?token=…` (15 min), built with
  `URI.encode_www_form` (`+` = space). Tokens are opaque, signed, single use; send them back exactly as received.
- Unverified users can log in, read, like, bookmark, edit their profile and edit/delete their own content, but creating
  articles, comments and replies is a 403 `{errors:{email_verification:["Verify your email address to create articles and comments"]}}`.
- None of these endpoints use the cookie or need `Origin`. Rate limit counters live in Rails' cache (memory in
  development: restarting Rails resets them). Behind the Worker every user shares one IP, so the per-IP limits are
  site-wide.

**Pagination:** `page` (≥1), `per_page` (default 10, max 100) → `meta { page, per_page, total_count, total_pages }`.

**Slugs** (Rails README "Article slugs and URLs"; frontend: "Slugs in article URLs" under "What's built"):
- `slug` comes from the title: accents removed (`đ` → `d`), lowercase `[a-z0-9-]`, ≤ 80 characters, `bai-viet` when
  the title has nothing usable. Rails sets it on create and **whenever the title changes**. It is not unique and
  never sent by clients.
- `path_param` = `"<id>-<slug>"` (`"5-hoc-rails-co-ban"`), in every Article and ListItem (lists, search, profile,
  show, create, update).
- Every article `:id` / `:article_id` in the API accepts `5` or `5-<anything>`. Rails uses only the leading id:
  a stale slug still returns the article, with the current `slug`/`path_param`. **Rails never redirects.**
- Id format (Rails `Article::PARAM_FORMAT`): `/^([1-9][0-9]{0,18})(?:-|$)/`. `abc`, `0-x`, `05` and `5abc` are a
  404. Visibility is unchanged: someone else's private article is a 404 by id and by id-slug.

**Search** (`GET /articles?q=...`, no separate endpoint; Rails README "Searching articles"):
- Titles and bodies. Accents and case don't matter, both ways (`hoc rails` = `HỌC RAILS` = "Học Rails",
  `da nang` = "Đà Nẵng"). Every word must match, as a **word prefix** (`rai` → "rails", `ails` → nothing).
  No stemming, no stop words.
- Ordered by relevance (title matches above body-only matches), then newest first.
- Same visibility, `page`/`per_page` and `meta` as the normal list, plus `meta.query` (the query as searched).
- `q` is trimmed (Unicode whitespace too), whitespace runs become one space, cut to 100 characters.
  Empty/whitespace-only or non-string `q` (`q[]=x`) = exactly the normal list, without `meta.query`.
- Plain words, not a query language: quotes, `&`, `|`, `!`, `:`, `*` and parentheses are ignored.
  A `q` with no words (`!!!`) = an empty list, not an error.
- No highlighting and no HTML in the results: the usual list items with plain-text `excerpt`.

**Markdown:** `body` is raw Markdown (10–50,000 chars), returned exactly as typed (may contain HTML).
`excerpt` is plain text (≤200 chars). Show it as text, never as HTML. Comments are plain text.

**Uploads:** multipart/form-data, field `user[avatar]` / `article[cover_image]`. JPEG/PNG/WebP
only (Rails checks the file's signature bytes), max 5 MB. An empty field means no change.
`remove_avatar=true` / `remove_cover_image=true` deletes the image (a new file wins). An invalid
image fails the whole request (422 under the field name) and saves nothing. Don't set
`Content-Type` yourself.

**Usernames:** 3–30 characters of `[A-Za-z0-9_]`, unique ignoring case. Passwords: min 8.
`commenter` defaults to the username.

### JWT auth flow
- The access token (HS256 JWT, 15 min) comes in the body and is sent as `Authorization: Bearer`.
  It dies immediately on logout, a password change or log-out-everywhere.
- The refresh token is the httpOnly cookie `refresh_token`: `SameSite=Strict`,
  `Path=/api/v1/auth`, 30 days, Secure in production. JavaScript never sees it.
- Refresh tokens are **single use with reuse detection**. Two refreshes carrying the same
  cookie (two tabs, or two concurrent requests) revoke the whole session. So run at most one
  refresh at a time: single-flight within a tab, plus `navigator.locks` across tabs.
- A password change revokes every session, including the token that made the request. Adopt
  the returned session immediately.
- Origin check: signup, login, refresh and logout need `Origin` in the allowed list.
  Development allows only `http://localhost:5173`; production reads `APP_ORIGIN` on the Rails side.

## Architecture decisions (fixed)
1. **SSR renders as an anonymous visitor only.** The server never holds the user's token.
   After hydration the client calls `/auth/refresh` once and keeps the access token in memory
   (Pinia), never in localStorage or a readable cookie. Login-dependent UI renders identically
   on server and client until auth is known (`auth.status === 'unknown'` placeholder, or
   `<ClientOnly>`). If an article 404s during SSR and the user turns out to be logged in,
   refetch it on the client (already wired in `pages/articles/[id]/index.vue`).
2. **One API wrapper** (`plugins/api.ts` → `$api`, `useApiFetch`). It adds the Bearer token.
   On a 401 it refreshes once (one in-flight refresh shared by concurrent requests), then
   retries. If the refresh fails: clear auth and redirect to `/login`.
3. **One origin:** the proxy forwards `/api/**` and `/rails/active_storage/**` to Rails
   (`NUXT_RAILS_URL`) with cookies and Set-Cookie, in Node and in Workers. In production the Worker's own
   entry (`server/worker-entry.ts`) proxies browser requests before Nitro, streaming (DEPLOY.md explains why).
4. **Ant Design Vue** through `@ant-design-vue/nuxt` (SSR style extraction).
5. **Markdown:** `renderMarkdown()` is the only HTML source and `<MarkdownContent>` the only `v-html`.
   - markdown-it with `html: false`, `linkify: true`, `breaks: true`, then sanitize-html
     (pure JS, runs in Workers). DOMPurify was ruled out: jsdom doesn't run in Workers.
   - Links: http/https/mailto only, new tab with `rel="noopener noreferrer nofollow"`.
   - Images: **only this site's own uploads** (`isOwnImagePath`: exactly
     `/rails/active_storage/representations/proxy/<a>/<b>/<file>`, already normalized, no query or fragment).
     Any other image, external http(s) ones included, is shown as its alt text. (Until inline images were added,
     http/https images from any host were shown; the CSP still allows `img-src https:`.)
   - "Insert image" in ArticleForm (editor toolbar slot): one upload at a time, `![Uploading…]()` at the cursor →
     `POST /article_images` → `![file name](url)`; on failure the placeholder is removed and a message shown
     (`utils/article-images.ts`). No paste or drag and drop.
   - highlight.js languages: ruby, javascript, typescript, bash, json, sql, xml/html, css.
   - All raw HTML is escaped (no inline subset).
6. **Pinia** via `@pinia/nuxt`; route guards become route middleware; TypeScript kept simple.
7. **Editor (step 4):** a textarea, no editor library.
   - Ant Design Tabs "Write" / "Preview" (preview uses MarkdownContent), plus a side-by-side mode on wide screens.
   - Monospace, auto-size.
   - Toolbar: bold, italic, heading, link, inline code, code block, bulleted list, numbered list.
     Buttons wrap the selection or insert a template at the cursor.
   - A "Markdown supported" help popover.
8. **SEO:** list, detail and public profile pages are server-rendered with title, description,
   canonical and Open Graph tags. Absolute URLs come only from `NUXT_PUBLIC_SITE_URL`: required
   in production (every request answers 500 without it), request origin in dev only.

## What's built
```
app/
  app.vue                 titleTemplate "%s · DevBlog", <AExtractStyle> + <a-config-provider :theme="appTheme">
  error.vue               404/error page (own AExtractStyle + default layout)
  layouts/default.vue     a-layout, AppHeader, content max-width 960px, padding 24px 16px
  pages/index.vue         301 → /articles
  pages/articles/index.vue  SSR list and search results (?q=), URL pagination, crawlable page links,
                            own search input (debounced router.replace)
  pages/articles/[id]/index.vue  SSR detail at /articles/<path_param>, Markdown, SEO, 404/503 status,
                            301 to the current path_param; 720px reading column, "N min read"
                            (readingMinutes), Edit + Delete (Modal.confirm) in a "…" menu for the author only
  pages/articles/new.vue, [id]/edit.vue  article form (middleware 'auth'); edit loads on the
                            client once logged in, 404 / 403 (not the author) panels
  pages/login.vue, signup.vue  forms (middleware 'guest'), back to ?redirect= afterwards; login: "Forgot your password?",
                            "Password changed" notice for ?password_reset=1
  pages/verify-email.vue  the verification link: POST /email/verify on the client only (see "Email verification")
  pages/forgot-password.vue, reset-password.vue  password reset by email (no guest middleware)
  pages/me/index.vue      own account (middleware 'auth'): ProfileForm, Security card (link to
                            the password page, "Log out everywhere" with Popconfirm)
  pages/me/password.vue   password change (middleware 'auth'), success panel
  pages/me/bookmarks.vue  Saved articles (middleware 'auth'): fetched on the client, URL pagination, keep-with-Undo
  pages/users/[username].vue  SSR public profile + SEO, 404, 301 to the real username case
  components/  VerifyEmailBanner (layout), VerifyEmailNotice, ResendVerificationButton, AppHeader (search, guest buttons / avatar menu: New article, Saved articles, My profile, Public profile,
               Change password, Log out), HeaderSearch (live suggestions), HighlightText, LinkButton, UserAvatar, UserChip, StatusTag, LocalTime,
               ArticleCard, ArticleCardList, RelativeTime, MarkdownContent, ArticleForm, MarkdownEditor, CoverImageInput,
               UrlPagination, ArticleComments, CommentItem, CommentForm, ProfileForm, AvatarInput, LikeButton, CommentCount,
               BookmarkButton, BookmarkIcon (static SVG ribbon: Ant has no bookmark icon),
               ServerWaking ("waking up" panel with auto-retry)
  composables/ useApiFetch, usePageSeo, useSiteUrl, useSsrStatus (+ useSsrErrorStatus), useSearchSuggestions, useArticleStates,
               useThemeVars, useNow, useListLoading, useLoginFirst (utils/login-gate.ts),
               useServerErrors (+ ruleFrom) for Ant Design forms, useLinkToken (token pages)
  middleware/  auth.ts, guest.ts (both defer to plugins/auth.client.ts while auth is unknown)
  plugins/     api.ts ($api: Bearer, 401 → refresh → retry), auth.client.ts (refresh once after hydration),
               link-token.client.ts (moves a #token= hash out of the address before the router starts)
  stores/article-states.ts  hearts + bookmarks (utils/article-states.ts with $api): likeView, bookmarkView,
                  bookmarkedAt, toggleLike, toggleBookmark, loadStates, setUser, stamp, seed
  stores/email-verification.ts  unverified, refreshUser() (GET /me, single-flight), resend() + one shared resendStatus
  stores/auth.ts  status, user, isLoggedIn, getAccessToken(), refresh(), login, signup, logout,
                  changePassword, logoutEverywhere, setSession, setUser, clear, isAuthor(id)
  types/       API shapes
  utils/       markdown, api-errors (toApiError + retryAfter, fullMessages, formErrors, parseRetryAfter, rateLimitMessage),
               email-verification (takeLinkToken, hasLinkToken, isUnverified, isEmailVerificationError, verifyOutcome,
               resetOutcome), format, profile,
               redirect (safeRedirect, loginLocation), auth-rules (validators = User model),
               auth-guard (guard decisions), session-lock (navigator.locks),
               article-form (validators = Article model, image check, FormData builder),
               markdown-editor (toolbar edits), pagination (pageParams, pageQuery,
               lastPageRedirect), comments (toThreads, add/replaceComment, canEdit/canDelete/canReply,
               countDelta, isGoneError, visibleCount, mentionOf, commentBy), profile (profilePath,
               profileFormData), format (formatDate, formatMonth, formatRelative), theme (appTheme), search (normalizeSearchQuery,
               routeSearchQuery, articleListQuery, searchInputQuery), highlight (highlightSegments,
               snippetAround), latest-request (createLatestRequest), article-states (createArticleStates,
               watchArticleStates), login-gate (createLoginGate), article-path (articleIdFromParam, articlePath, articleRedirectPath)
server/utils/rails-proxy.ts        proxyToRails(): the proxy in plain fetch (+ utils/rails-target.ts)
server/worker-entry.ts             production Worker entry: assets, then the proxy (streams), then Nitro
server/middleware/rails-proxy.ts   the same proxy for `npm run dev` and SSR's in-process calls
server/middleware/00.require-site-url.ts   production check for NUXT_PUBLIC_SITE_URL
server/plugins/keep-awake.ts       cron (cloudflare:scheduled) → GET /up on Rails
server/utils/security-headers.ts   SECURITY_HEADERS (routeRules '/**'): framing, nosniff, Referrer-, Permissions-Policy
server/plugins/content-security-policy.ts   production: per-response nonce + full CSP on SSR pages (+ utils/content-security-policy.ts)
shared/utils/site-url.ts   parseSiteUrl     shared/utils/api-unavailable.ts   isUnavailableStatus, WAKING_UP_MESSAGE
tests/   Vitest (markdown XSS, proxy target and proxy, site URL, ...)
```
- **Proxy:**
  - `proxyToRails()` (fetch, `redirect: 'manual'`, bodies streamed): Host = Rails, `X-Forwarded-Host/-Proto` =
    frontend (the site URL for SSR calls), Cookie/Origin/Authorization through, every Set-Cookie back without
    `Domain`, a `Location` on the Rails host made relative. Drops hop-by-hop and Cloudflare `cf-*` headers.
  - Refuses paths that normalize outside the two prefixes (`/api/../x`, `%2e%2e`).
  - Errors in Rails' format: 502 Rails unreachable; 504 "waking up" after the timeout (SSR 15 s, browser 60 s,
    response headers only); 503 "waking up" for an HTML answer (Render's spin-up page), both with `Retry-After: 30`.
  - During SSR, `$api` calls the proxy in-process without user cookies. `$api` doesn't retry 502/503/504.
- **Cold starts:** `isUnavailableStatus` (502/503/504) → pages answer 503 + `Retry-After` (`useSsrErrorStatus`)
  and render `<ServerWaking :retrying @retry>` instead of the error panel: countdown after hydration, 10 s ×
  12 automatic retries, Retry now. `error.vue` shows it for thrown 502–504 too.
- **Auth:**
  - The access token is a closure variable inside the auth store, not store state, so it never
    lands in the SSR payload. Read it with `auth.getAccessToken()` (only `$api` needs it).
  - `refresh()` is single-flight (one shared promise). Refresh, login, signup and logout all run
    under the Web Lock `devblog-auth-session`, so tabs never send the same refresh cookie twice.
    Login/signup/logout first wait for a refresh in flight, so its late result can't overwrite them.
  - Any refresh failure (401, or Rails unreachable) makes the user a guest.
  - Guards: `definePageMeta({ middleware: 'auth' | 'guest' })`. While `auth.status === 'unknown'`
    the middleware lets the page through (it can't decide during SSR/hydration); the page shows a
    placeholder, and `plugins/auth.client.ts` applies the same check (`routeGuardRedirect`) once
    the startup refresh is done. Pages behind `auth` must render a skeleton until `auth.isLoggedIn`.
  - `?redirect=` only accepts same-site paths and never /login or /signup (`safeRedirect`, tested).
  - Forms: `ruleFrom('Email', validateEmail)` for client rules (trigger `blur`, Rails wording);
    `useServerErrors(form, fields)` + `v-bind="serverErrors.itemProps('email')"` on `a-form-item`
    for 422s; `serverErrors.form` (base, 401, 403, network) in an `a-alert` above the form.
  - Logout goes to `/`, which redirects to `/articles`.
- **Data fetching:** `await useApiFetch<T>('/articles', { query: { page } })`.
  - Watch `auth.user?.id`, not the token, to refetch on login or logout.
  - `useSsrErrorStatus(error)` after a failed main fetch (404, or 503 while Rails wakes); `useSsrStatus(code)` otherwise.
  - `usePageSeo(() => ({ title, description, path, image, type, noindex, article }))`.
- **Articles (step 4):**
  - `ArticleForm` sends `articleFormData()` (always multipart) with `$api`; 422s go next to
    title / body / status / cover image (`useServerErrors`), everything else above the form.
    Leaving with unsaved changes asks first (route leave + `beforeunload`).
  - `MarkdownEditor`: toolbar edits are pure functions (`formatEdit`), applied with
    `document.execCommand('insertText')` so Ctrl+Z works (falls back to setting the value).
    Ctrl/⌘+B, I, K. "Side by side" appears only at ≥ 900px. The preview is debounced in split mode.
  - `CoverImageInput`: Upload dragger with `before-upload` returning false (nothing uploads
    by itself), 16:9 preview from an object URL, Replace / Remove / Undo. `checkImageFile`
    mirrors Rails: signature bytes (not the name or declared type) and 5 MB.
  - The form pages render a skeleton until `auth.isLoggedIn`, so Tabs/Upload never hydrate.
- **Comments and profiles (step 5):**
  - `ArticleComments` (under the article card): not awaited, but SSR still renders the public
    comments. Refetches when `auth.isAuthor(article.user_id)` changes (the author also gets
    non-public ones, shown with a StatusTag). Sorted newest first on the client (the API sends
    oldest first). The name is `author.username` (links to the profile) with its tiny avatar;
    old comments without `author` show the free-text `commenter`, no link. New comments are
    sent as `status: 'public'` without `commenter`. Replies and editing: see "Comment replies and editing".
  - Public profile: `/users/:username` is fetched with `encodeURIComponent`. A different case or
    a page past the last 301s to the canonical URL. Description "N public articles. Joined
    <Month YYYY>" (`formatMonth`, UTC, so SSR = client), og:image = avatar thumb, type `profile`.
    Your own profile shows "Edit profile" once auth is known.
  - `UrlPagination` holds the URL pagination of both lists (crawlable page links, the size
    changer added after mount, scroll to top).
  - `ProfileForm` sends `profileFormData()` (multipart) to `PATCH /me`, then `auth.setUser()`;
    422 under username / email / avatar. `AvatarInput` = CoverImageInput's logic with a round
    96px preview (Replace, Remove, Keep current, Undo remove), same `checkImageFile`.
  - `auth.changePassword` / `auth.logoutEverywhere` replace or clear the refresh cookie, so they
    run under the session lock (a concurrent refresh with the old cookie would fail and clear
    the new one). They can't use `$api`: its 401 → refresh would wait for the lock they hold.
    So they do their own Bearer + one refresh-and-retry outside the lock. After a password
    change, other tabs of the same browser stay logged in: they share the new cookie.
- **Search:**
  - Shared rules (`utils/search.ts`): `normalizeSearchQuery` = Rails' trimming (whitespace, 100 chars,
    non-string → ''). We only search from **2 characters** (`isSearchable`); a shorter `?q=` shows the
    normal list. Debounce 300 ms (`SEARCH_DEBOUNCE_MS`). VueUse through `@vueuse/nuxt`.
  - `HeaderSearch` (in AppHeader, hidden ≤ 720px where a search icon links to `/articles`):
    Ant Design AutoComplete, client-only (rc-select ids differ between SSR and client). The server renders
    a plain `<form action="/articles">` of the same size, so it works before hydration / without JS.
    `useSearchSuggestions` (debounced, `per_page=5`, `createLatestRequest`: a new search aborts the
    previous request and a late older response is dropped). Options: up to 5 articles (title + snippet,
    highlighted), "See all N results", or one disabled status item (Searching… / No articles match / failed).
    Enter picks the active option, otherwise opens `/articles?q=`; arrows move; Escape closes.
  - Results page: same page as the list. `q` comes from the URL, so SSR, shared links and the back button
    work. The input updates the URL with `router.replace` (no history per keystroke), back to page 1,
    `per_page` kept; the fetch follows the URL. `UrlPagination :query="{ q }"` keeps q on page links.
    Stale responses: each query is its own `useFetch` key and `data` follows the current key; within a key
    Nuxt aborts the previous request (dedupe `cancel`; `$api` passes the AbortSignal on).
    With q: heading "Results for “q”", count, "Clear search", `a-empty` state, `noindex, follow` and no
    canonical (`usePageSeo noindex`). Without q the SEO tags are unchanged.
  - Highlighting without HTML: `highlightSegments(text, query)` → `{ text, match }[]`, rendered by
    `HighlightText` with `<mark>` in a `v-for`. Matching is accent- and case-insensitive like Rails
    (folded per character with an index map back to the original, so "hoc" marks "Học"), word prefixes
    only, query words split on whitespace and the characters Rails ignores, regex characters escaped;
    overlapping/adjacent matches are merged. Titles and excerpts in the dropdown and the results list.
- **Comment replies and editing** (`ArticleComments` → `CommentItem` + `CommentForm`; rules in `utils/comments.ts`, tested):
  - Threads: top-level comments newest first, replies oldest first under them, indented one level (44px, 28px on
    phones). `data` keeps the API's order; `toThreads` makes the shown order. Everything stays in the SSR HTML, plain
    text, no `v-html`. Heading "Comments (N)" = `visibleCount` (replies included, placeholders not).
  - A reply to a reply starts with an `@username` link (`mentionOf(comment)`: `reply_to`, to the profile), its own
    element: never put "@username" into the body. Not when the author answered their own reply: Rails still sets
    `reply_to` to them, the frontend hides "@yourself" (the data stays). The form then says "Replying to yourself".
  - Placeholder (`deleted`): only "This comment was deleted", no avatar, author, time or actions. Its replies stay and
    can be answered; the placeholder itself has no Reply (Rails would answer 422).
  - Reply: on every comment and reply (not placeholders), also for guests and while auth is unknown (SSR = client);
    guests go through `useLoginFirst` to `/login?redirect=`. One form at a time, under the thread, "Replying to @x".
    It is sent with the clicked comment's id (Rails moves it into the thread). The draft is the parent's v-model, so it
    survives moving the form to another comment; Cancel/Escape discards it.
  - Edit: the comment's author only (`canEdit`: not the article's author, not placeholders, not author-less old
    comments). The text is swapped for the form (Save/Cancel), one edit at a time, independent of the reply form.
    Unchanged text sends nothing. "edited" from `edited_at` only, with the time in a tooltip.
  - Delete: the comment's author or the article's author (`canDelete`), Popconfirm ("Its replies stay…" when it has
    replies). Edit and Delete appear once auth is known.
  - Updates: POST and PATCH responses go into the list locally (`addComment` / `replaceComment`; PATCH has no
    `replies`, the thread keeps its own). After a DELETE the list is **fetched again**: Rails decides between a
    placeholder and removal (and drops a placeholder with its last reply), the frontend never guesses.
  - Deleted meanwhile (`isGoneError`): 404 `errors.comment`, 422 `errors.parent` on a reply, 422 `errors.base` on an
    edit → a message ("Your reply was not posted…", "Your changes were not saved…", "already deleted") and a refetch;
    a form whose comment is then gone or a placeholder closes. A 404 for the article and 422 `body` are not this
    (`body` goes under the field, anything else above the form).
  - `CommentForm` (new comment, reply, edit): `submit` resolves (saved: the form resets), resolves `false` (handled by
    the parent: text kept), or throws (422 `body` under the field, else an alert). The field label is the `label`
    prop (an `aria-label` attribute would not reach the textarea's prop).
- **Likes and counts:**
  - Counts are server-rendered: `LikeButton` (heart + count) and `CommentCount` (links to
    `/articles/<path_param>#comments`) in the footer of `ArticleCard` (list, search results,
    profile) and in the detail page's action row (between thin dividers, under the body). The header dropdown shows both counts as
    plain text (no button: a click there picks the suggestion).
  - Liked state: `utils/article-states.ts` (plain Vue, tested; it holds the bookmark state too, one
    request for both), one instance per app in `stores/article-states.ts`, kept in closure variables (not
    store state, never in the payload). Every heart is "not liked" in SSR and during hydration. Each page
    calls `useArticleStates(() => status === 'success' ? ids : null)`: once the user is known, ONE
    `GET /me/article_states` for the page's ids. Keyed on user + ids, so pagination / a new search / login send
    one new request, the same ids never twice, and logout clears the hearts without a request.
    `ids` is null while the list loads and the load waits a tick, so on login (the list page refetches
    to include private articles) only the refetched list is loaded. A late response for an older page
    is dropped (`createLatestRequest`); a heart clicked while a load runs keeps its own state.
    `liked_by_me` is ignored.
  - Toggle: guests → `/login?redirect=<page>` (a click while auth is still unknown waits for it, more clicks
    meanwhile are ignored: `useLoginFirst` / `createLoginGate`, shared with BookmarkButton).
    Users: optimistic heart and ±1 at once, then `likes_count` from the response; on failure roll
    back to the previous state + `message.error` (404: "no longer available"; 401 is left to `$api`).
    Clicks on a heart with a request in flight are ignored (other hearts still work).
  - **Bookmarks** (`BookmarkButton`, icon only, no count: bookmarks are private): right after the heart and the
    comment count, on cards and in the detail page's action row (heart · comments · bookmark, even gaps: the button
    has the heart's 6px side padding instead of Ant's fixed icon-only width). Not pushed to the right edge: on cards
    with a thumbnail that put it mid-card, on cards without one at the far right.
    Same state module and the same rules as the heart (SSR/hydration "not saved", state from the page's one
    `/me/article_states`, optimistic, rollback, pending guard, per-flag: a heart in flight doesn't block the bookmark).
    Errors: 404 "This article is no longer available.", else "The article could not be saved / removed from your
    saved articles: …". `aria-label="Save for later"` + `aria-pressed`; the title says what a click does.
  - Count override: the response's count is stored with the `likes_count` it was made on; when the
    article is fetched again with a different `likes_count`, the fresh value wins.
  - `comments_count` on the detail page: `ArticleComments` emits `added` / `deleted` with the comment, the page applies
    `countDelta` (never below 0): +1 for a new **public** comment or reply (a reply to a private comment comes back
    private: the response's status counts), -1 when a public comment that was not already a placeholder is deleted
    (whether it became a placeholder or was removed), also for a 404 "already deleted"; nothing for a placeholder.
- **Saved articles** (`pages/me/bookmarks.vue`, header menu "Saved articles"):
  - `middleware: 'auth'`; SSR and hydration render skeleton cards (the server is a guest). The list is fetched on the
    client with `$api` once the user is known, and again on another page, page size or user (`createLatestRequest`: a
    late response for an older page is dropped). URL pagination (`UrlPagination`, `useListLoading`), `noindex`.
  - No `/me/article_states` for it: the list was fetched as the user, so `seed(user, since, items)` fills the hearts
    (`liked_by_me`) and the bookmarks (all saved) and marks the ids as loaded. `since = stamp()` is taken before the
    request, so an icon clicked while the list loads keeps its own state, as with a load. This is the only place
    `liked_by_me` is used.
  - Cards (`ArticleCardList saved-list` → `ArticleCard :saved-at`) show "Saved <RelativeTime>" next to the bookmark
    in the footer. **Removing a bookmark keeps the card until the next load** (decision): dimmed,
    "Removed from saved · Undo" (`aria-live`). Undo (or the icon) saves it again: a new bookmark, so the note shows the
    response's time (`bookmarkedAt`) and it moves to the top on the next load. "Removed" is just
    `bookmarkView().bookmarked === false`, so un-saving on the detail page and going back shows it too (the page
    remounts and reloads, so it is gone).
  - The count under the heading is `total_count` minus the cards removed on this page. A page that is past the end on
    the next load (its last articles removed) goes to the last page (`lastPageRedirect`, replace); nothing left → the
    empty state ("No saved articles yet", Browse articles). Known limit: after removals on page 1, page 2 can skip an
    item that slid up to page 1 (offset pagination).
- **Slugs in article URLs** (`utils/article-path.ts`, tested):
  - Article pages are `/articles/<path_param>` (`/articles/4-nuxt-and-vuejs`), edit pages `/articles/<path_param>/edit`.
    Every link goes through `articlePath(article)`: ArticleCard (title and `#comments`), the detail page's comment
    count and Edit button, the header search pick, the form's Cancel, after create, after an edit (the **response's**
    `path_param`: the title may have changed), edit's "Back to the article". The frontend never builds a slug.
  - `articleIdFromParam` = Rails' `PARAM_FORMAT` (`/^([1-9][0-9]{0,18})(?:-|$)/`) **plus `Number.isSafeInteger`**:
    an id above 2^53 − 1 would round to another article (and then redirect there), so it is refused. Decision: JSON
    ids are numbers everywhere in the frontend, so the route doesn't keep the id as a string either. `validate` on
    the detail and edit pages uses it: no match (`abc`, `05`, `0-x`, `4abc`, `9007199254740992`) is a 404
    without an API call. API calls (show, like, comments, PATCH, DELETE) always use the numeric id.
  - Detail page: once the article has loaded and the param isn't `path_param` (old `/articles/4` links, a stale slug
    after a rename), `navigateTo(articleRedirectPath(...), { redirectCode: 301, replace: true })`, query and hash
    kept. Runs once after the SSR fetch (a real 301, relative `Location`) and in a watch on the article and the
    param (client navigation, the client refetch of a private article that 404'd during SSR, ServerWaking's
    retry). Never for a 404/503 (no article, no redirect). Browsers keep `#comments` across the SSR 301.
  - The detail page's `definePageMeta` `key` is the numeric id. NuxtPage's default key is the interpolated path, so
    the redirect would remount the page and `useFetch` would fetch the article again; with the id key the page
    stays and the redirect costs no request. Different articles still get their own instance.
  - The edit page parses the id the same way but never redirects (noindex, behind login).
  - SEO: canonical and `og:url` = `/articles/<path_param>`; the 404/503 states keep `/articles/<id>` (noindex).
- **Email verification and password reset** (`utils/email-verification.ts` and `api-errors.ts`, tested):
  - **Token pages** (`useLinkToken`): `?token=` and `#token=` both work (a hash never reaches a server; Rails could
    switch to it without a frontend change). `<meta name="referrer" content="no-referrer">`, `noindex`, no canonical.
    SSR renders a neutral state and never calls anything with the token; `payload.path` is set to the bare path (Nuxt
    otherwise writes the request URL, query included, into the HTML). `plugins/link-token.client.ts` (order -25, before
    `nuxt:router`) moves a `#token=` hash into memory with `history.replaceState`: Nuxt's start-up scroll would otherwise
    pass `#token=…` to vue-router as a CSS selector, whose dev warning prints it. After mount `take()` reads the token,
    `router.replace`s `?token=` away, and the page keeps it in a local variable only: never rendered, logged or in the
    title. A reload then says "this link is incomplete: open the link from your email again".
  - **`/verify-email`**: "Verifying your email…" (SSR), then verified / invalid (422, 400) / incomplete (no token) /
    error with Try again (network, 5xx; the token stays in memory). After the answer it waits for auth and, if logged in,
    refetches `/me`: an invalid or used link then says "already verified" (with the address) or offers "Send a new link";
    guests get "Log in to request a new link". Any account's link works for anyone (alice can open bob's).
  - **Unverified users** (`verification.unverified` = logged in and `email_verified_at === null`; false while auth is
    unknown): `VerifyEmailBanner` at the top of the content ("Verify your email: we sent a link to {email}." + Resend;
    not on `/verify-email`). It refetches `/me` when the tab becomes visible again, so verifying in another tab clears
    the banner and the notices without a reload. `VerifyEmailNotice` replaces the new-article form, the new-comment form
    and the reply form (closable: closes the reply area). Comment drafts live in `ArticleComments`, so they come back
    after verifying. The article form, once shown, stays (a stale state must not throw away a typed article).
  - **Resend** (`ResendVerificationButton`): one shared state in the store, so the banner and a notice agree: "Sent: check
    your inbox.", the 429 wait, or another error; 422 "already verified" → message + `/me` refetch.
  - **403 `email_verification` anyway** (stale state): shown in the form (as Rails' sentence: `email_verification` is a
    sentence key in `fullMessages`, like `base`) and `/me` is refetched; comments/replies then become the notice, the
    article form adds "Resend the verification email" to its alert.
  - **Email change** (`ProfileForm`): a response with a new email and `email_verified_at: null` → "We sent a verification
    link to {new}" alert; the banner follows from the store.
  - **429**: `toApiError` reads `Retry-After` (whole seconds only) into `retryAfter` and says "Too many requests. Please
    try again in up to N minutes." (rounded up; "up to": it is the whole window). `useServerErrors` shows it above the form.
  - **`/forgot-password`**: shows the 202 `message` as is ("Check your inbox"; "Send it again" keeps the address), never
    whether the account exists; logged in: a note and their address filled in.
  - **`/reset-password`**: skeleton until mount, then the form (signup's rules). 204 → `auth.clear()`, `auth.logout()`
    (`DELETE /auth/logout` clears the revoked cookie), `/login?password_reset=1`. Other tabs fall out on their next
    request or refresh. 422 `token` (or 400) → "invalid or expired" + Request a new link; 422 password fields under the
    fields, the form stays.
- **UI conventions:**
  - `a-typography-title :level="2"` page headings; `a-card` for content; `a-result` for 404/error/403 panels.
  - `a-skeleton` while loading; `a-alert` + Retry for list errors; LinkButton for buttons that navigate.
  - `<LocalTime>` for every timestamp: UTC during SSR, then local time.
  - Forms should show 422 errors per field. `toApiError()` normalizes any error; form errors
    should live under the field's key (`cover_image`, `avatar`, `current_password`).
  - Use Ant Design `message`/`notification` only on the client.
  - **Theme:** `utils/theme.ts` (`appTheme`) is the one place for colors, radius and spacing, applied by
    `<a-config-provider>` in app.vue and error.vue. Our own components bind `useThemeVars()` (Ant Design
    tokens from `theme.useToken()` as `--token-*` CSS custom properties) on their root and use
    `var(--token-…)` instead of fixed values (ArticleCard, ArticleCardList, LikeButton, CommentCount,
    HighlightText). Tokens are the same on server and client.
  - **Article cards** (`ArticleCardList` → `ArticleCard`, on the list, search results and profile): white
    surface, text left and a 200×112 16:9 thumbnail right (none = full-width text; < 768px thumbnail on
    top), meta row (avatar + username link, relative time), title clamped to 2 lines, excerpt to 3 (2 on
    mobile), footer with heart, comment count and a "Private" tag. The whole card opens the article
    without nested links: the title link's `::after` covers the card, and the author link, the time
    tooltip, the heart and the comment link sit above it (`.card-raised`, z-index 1); keyboard focus on
    the title draws the ring around the card. A cover that fails to load (also before hydration) is
    dropped. Title heading level is a prop (h3 on /articles, h4 on profiles).
  - **List loading** (`useListLoading`): a *different* list (page, search, profile page) shows skeleton
    cards, since Nuxt keeps the previous key's data meanwhile; a refetch of the *same* list (login/logout)
    keeps the cards dimmed, so logged-in visitors get no skeleton flash after hydration.
  - **Relative times** (`<RelativeTime>`, "2 hours ago" + full local date in a tooltip): `formatRelative`
    uses elapsed time and a fixed `en` locale (no timezone); `useNow()` puts the server's `Date.now()` in
    the payload (`useState`), so hydration renders the same text, then switches to the browser clock and
    ticks every minute (one timer). `<LocalTime>` stays for absolute dates (detail page, comments).

## Commands (PowerShell, in D:\ROR\blog-nuxt; Rails must run on :3000)
| | |
| --- | --- |
| `npm run dev` | Dev server, http://localhost:5173 (`--strictPort`) |
| `npm run typecheck` | `nuxt typecheck` (vue-tsc) |
| `npm test` | Vitest (run from PowerShell) |
| `npm run preview` | `nuxt build` + `wrangler dev --port 5173`: the real Workers runtime; needs `.dev.vars` (copy `.dev.vars.example`); stop `npm run dev` first |
| `npm run deploy` | build + `wrangler deploy` by hand. Normally a push to `master` deploys (Workers Builds, DEPLOY.md) |

Demo logins: `alice@example.com` / `bob@` / `carol@`, password `password123`.

## Status
- [x] 1. Setup: modules, proxy, runtime config, layout and header
- [x] 2. Article list and detail: SSR, pagination, Markdown, SEO, XSS tests
- [x] 3. Auth: login, signup, logout, refresh flow (single-flight + cross-tab lock), `$api`
      401→refresh→retry, header user menu (My profile, Logout), middleware `auth` / `guest`,
      safe `?redirect=`, minimal protected `/me`. Checked: typecheck, Vitest, SSR of /login,
      /signup, /me and the login/refresh/logout calls through the proxy (curl). **Not yet checked
      in a browser** (hydration warnings, the cross-tab lock, 401 → refresh → retry after the
      15-minute token expiry).
- [x] 4. Article create/edit/delete: `/articles/new`, `/articles/:id/edit` (author only, else a
      403 panel), Markdown editor (decision 7), cover image (preview, client-side type/size
      check, replace/remove/undo, sent as multipart), 422 errors per field, Edit/Delete on the
      detail page (author only, Popconfirm, then the list). Checked: typecheck, Vitest (toolbar
      edits, validators, image check, FormData), and in headless Edge against `npm run dev`:
      create with cover → detail, edit + remove cover, mocked 422 under the fields, bob gets
      403 on edit and no buttons, delete → list, guest → /login. **Not checked:** in
      `npm run preview` (workerd), a real Rails 422 for an upload, Safari/Firefox.
- [x] 5. Comments (plain text, username + tiny avatar, newest first, form for logged-in users,
      author deletes with Popconfirm), public profile `/users/:username` (SSR, SEO, 404, paginated
      public articles), my profile (username, email, avatar with preview/remove, 422 per field),
      password change (`/me/password`, adopts the new session, says other sessions were logged
      out), log out everywhere, header menu items. Checked: typecheck, Vitest, SSR with curl
      (profile tags, 404, 301s, comments in the HTML), and in headless Edge against
      `npm run dev` with no hydration warnings: guest view, bob posts (empty → client error) and
      gets a username 422, alice deletes, carol uploads and removes an avatar, gets a wrong
      current password 422, changes the password and a second browser context is logged out.
      **Not checked:** `npm run preview` (workerd), a real Rails 422 for an avatar upload,
      Safari/Firefox. Comments have no "private" option in the form (the API supports it; only
      the article's author would ever see one).
- [x] Search (between 5 and 6): header search with live suggestions, results page `/articles?q=`,
      highlighting without v-html (see "Search" above). Checked: typecheck, Vitest (highlight: accents,
      regex characters, no match, several words, overlapping/adjacent; search: normalizing, URL queries,
      latest-request, debounce = one request, slow older response doesn't win). Headless Edge, all
      passed, against `npm run dev` **and** the production build in workerd (`wrangler dev`): one request
      per typed word, per_page=5, loading / no results / See all, arrows + Enter, Escape, Enter →
      results, slow older response loses (header and page), router.replace keeps history length,
      heading/count/clear link, marks on "Đà"/"Nẵng", noindex, pagination keeps q, empty state,
      1 character → normal list, back/forward, no hydration warnings, phone width. SSR in workerd with curl:
      results, marks, noindex without canonical, empty state, past-last-page redirect keeps q, a
      `<script>`/`"><img>` query stays text (parsed with parse5). **Not checked against real Rails**: it
      answered 500 (`uninitialized constant Article::PgSearch`, it needs a restart after the pg_search gem),
      so these ran against a mock API that follows the README contract.
- [x] Likes and counts: heart + count and comment count on cards, search results, profile list and
      the detail page (SSR), counts in the header dropdown, optimistic like/unlike with rollback and
      pending-click guard, liked state from one `GET /me/likes` per page, `comments_count` synced on
      the detail page (see "Likes and counts" above). Checked: typecheck, Vitest (optimistic toggle and
      response count, rollback, double click = one request, one /me/likes per page across login /
      pagination / refetch / logout, stale page response dropped, click during load kept, 100-id cap,
      retry after a failed load). **Not checked yet:** in a browser against real Rails (hydration
      warnings, the login redirect, the dropdown layout), `npm run preview` (workerd).
- [x] Article card restyle: ArticleCard / ArticleCardList on list, search and profile (see "UI conventions"),
      theme tokens, relative times, skeletons. Checked: typecheck, Vitest (formatRelative), headless Edge
      against `npm run dev` + real Rails: no hydration warnings as guest and as alice (also after a reload),
      card click → article, author click → profile, guest heart → /login, liked state restored after reload,
      Private tag, search marks, keyboard focus ring, skeletons at 1280 and 390 px, no horizontal overflow at
      390 px. **Not checked:** `npm run preview` (workerd), Safari/Firefox, a real cover image (demo covers
      are solid color).
- [x] 6. Deploy to Cloudflare Workers (2026-11-27; DEPLOY.md): vars in `wrangler.jsonc` (no secrets needed),
      `APP_ORIGIN` on Render (no host setting: `config.hosts` is off), custom Worker entry that streams the
      proxy, cold-start handling (timeouts, Render's loading page → 503, ServerWaking panel), optional keep-awake
      cron. Checked: typecheck, Vitest (proxy headers/cookies/redirects/timeouts against a mock and a real HTTP
      server); workerd against local Rails (upload, cookies, images) and against a fake hanging Rails (SSR 503 after
      15 s, browser 504 after 60 s, HTML → 503, cron → /up, panel countdown and auto-retry in headless Edge);
      **workerd against live Render** in headless Edge: signup, login + reload (Secure host-only cookie rotated),
      avatar upload, article with cover + code block, like (restored after reload), comment, search
      suggestions + results, view-source content and OG tags, image headers, delete. **Live:** SSR, canonical/OG
      on the workers.dev host, API, images, assets, 404s, Origin check, login + reload + logout in Edge; a real
      cold start answered with Render's loading page (→ 503 panel). **Not checked live:** content features on the
      production data (the database was empty; see the DEPLOY.md smoke test), the cron firing in production.

- [x] Slugs in article URLs (branch `feature/article-slugs`; Rails side live on Render): `/articles/<path_param>`,
      301 from old links and stale slugs, links, canonical (see "Slugs in article URLs" above). Checked: typecheck,
      Vitest (parser incl. the safe-integer limit, redirect decision with query/hash); curl against `npm run dev`
      **and** the production build in workerd (`npm run preview`) with local Rails: `/articles/<id>` and a stale
      slug + query → 301 with the right `Location`, `abc`/`05`/`0-x`/`4abc`/2^53/missing id → 404, slug URL → 200
      with canonical and `og:url`, list/search/profile cards link by `path_param`; the Rails log shows no API call
      for an invalid param. Headless Edge (30 checks) against both, no hydration warnings: old link → slug URL with
      `#comments`, client push of an old link → one GET and one history entry, stale slug on the same page → no
      fetch, card click, header search pick, create → `…-slug-test-da-nang`, Edit / Cancel, rename → new URL and
      the old one 301s, bob's 403 "Back to the article", private article: SSR 404 then client refetch → redirect
      with `#comments` (scrolled there), guest still 404. **Not checked:** on production (not pushed yet),
      Safari/Firefox.

- [x] Bookmarks (branch `feature/article-bookmarks`; Rails side live on Render): "save for later" button on cards and
      the detail page, Saved articles page `/me/bookmarks` with keep-with-Undo, hearts and bookmarks from one
      `GET /me/article_states` per page (see "Likes and counts" and "Saved articles" above). Checked: typecheck, Vitest
      (article states: both flags from one load, per-flag pending and click-during-load, logout, stale responses, seed,
      bookmarkedAt; login gate). Headless Edge against `npm run dev` + local Rails at 1280 and 390 px, no hydration
      warnings or horizontal overflow (104 checks in three runs):
      - States: one `/me/article_states` per page across login / reload / pagination / detail / profile, none for guests,
        logout clears without a request.
      - Button: SSR HTML all "not saved", guest → `/login?redirect=`, double click = one POST, a card click doesn't open
        the article, heart untouched, kept after reload, mocked 404 / 500 roll back with the message.
        Position (fix after the first deploy): heart · comments · bookmark with even gaps (21/20 px between glyphs) on
        cards with and without a thumbnail, the detail page and the Saved page (note right after the bookmark), at
        1280 and 390 px.
      - Saved page: SSR skeleton + noindex, guest → login → back, empty state, header item, newest first, hearts from
        `liked_by_me` with no `/me/article_states`, remove → dimmed + Undo + count, Undo → "Saved just now", reload past
        the end → last page, all removed → reload → empty state, a slow older page response is dropped, un-saved on the
        detail page → gone on return, logout from the page.
      The same 104 checks also passed against the production build in workerd (`npm run preview`) with local Rails.
      **Not checked:** against Render, Safari/Firefox, an article another author made private after it was saved
      (Rails hides it; the frontend has no special case).

- [x] Article detail restyle (visual only, no API or route changes): 720px column, "← Articles" link, large h1, meta row
      (author · date · edited · "N min read" from `readingMinutes()` in `utils/format.ts`, rendered in SSR too), Edit / Delete
      in a "…" dropdown (Delete asks with `Modal.confirm`; a Popconfirm would close with the menu), body without a card,
      action row between thin dividers. `MarkdownContent` prose styles (CSS only, theme tokens; `renderMarkdown` untouched):
      headings, lists, blockquote, code blocks scrolling inside themselves, images, tables, links; the editor preview uses
      them too. Comments: no "Comment as …" label (aria-label instead), 2-row textarea, right-aligned Post disabled while
      blank, own list markup instead of `a-comment` (bold author in the text color). Checked: typecheck, Vitest
      (readingMinutes). Headless Edge against `npm run dev` + local Rails at 1280 and 390 px, guest and author, on a dev
      article with h2/h3, nested lists, quote, long code block, image, table and a long comment: no horizontal overflow,
      no hydration warnings, the code block scrolls inside itself, the "…" menu closes when Delete opens the confirm, Cancel
      stays on the page, Post enabled only with text. **Not checked:** `npm run preview`, Safari/Firefox, dark mode (none yet).

- [x] Comment replies and editing (branch `feature/comment-replies`; Rails side on its branch `feature/comment-replies`,
      **not deployed yet**): one level of replies with "@username", inline reply form, edit with an "edited" label,
      delete by the comment's or the article's author with placeholders, deleted-meanwhile handling, `comments_count`
      rules (see "Comment replies and editing" above and the contract table). Checked: typecheck, Vitest (thread mapping,
      local add/replace, permissions for bob / alice / guests / placeholders / author-less comments, count rules,
      `isGoneError`); the API contract against local Rails with a script (reply to a reply, edit, 403s, 422s, 404s,
      placeholder, count). Headless Edge (147 checks per run) against `npm run dev` **and** the production build in
      workerd (`npm run preview`), both with local Rails, at 1280 and 390 px, no hydration warnings, console errors or
      horizontal overflow; demo data made through the UI on article 1:
      - Reply, reply to a reply (`@carol` link to the profile, body without it, same thread, oldest first), one form at
        a time (draft moves with it, focus, Escape), guest Reply → `/login?redirect=` → back after login.
      - Edit: prefilled, Save disabled when blank, a mocked Rails 422 under the field, replies kept, "edited" after a
        reload and in the SSR HTML.
      - Permissions: bob edits/deletes only his own; carol only Reply on others'; alice (article author) Delete but no
        Edit on others'.
      - Delete with replies → placeholder (no avatar/author/actions, replies kept and answerable, in the SSR HTML without
        the old text); deleting the last reply removes it.
      - Deleted meanwhile (through the API, as another user): reply → 404 message + refetch, edit → 404 message, reply to
        a fresh placeholder → 422 message, delete of a deleted reply → "already deleted" and its placeholder gone.
      - `comments_count` on the page equals Rails before and after each of the 11 actions.
      - Self-replies (follow-up, against `npm run dev`, 17 checks): answering your own comment or reply says "Replying
        to yourself" and shows no "@you" (Rails still stores `reply_to`); others' replies to you still show "@you".
      Screenshots at 1280 and 390 px (thread, placeholder, reply and edit forms, long words, line breaks).
      **Not checked:** a real Rails 422 on `body` (blank is blocked in the client; the 422 was mocked), against Render
      (Rails side not deployed), Safari/Firefox, a reply by the article's author under a private comment (Rails makes
      it private; the count rule uses the response's status, unit tested only).
- [x] Email verification + password reset (branch `feature/password-reset-email-verification`; Rails side on its branch
      of the same name, **not pushed, not deployed**: production first needs an email provider and
      `APP_URL`/`MAIL_FROM`/`MAIL_DELIVERY_METHOD` on Render, Rails README "Email delivery"). `/verify-email`,
      `/forgot-password`, `/reset-password`, "Forgot your password?" on `/login`, the unverified banner and notices, 403 and
      429 handling, the email-change notice (see the contract table, "Email verification and password reset" under
      "What's built", and Gotchas). Checked: typecheck, Vitest (token extraction from query and hash incl. form decoding,
      unverified check, 403 detection, error-to-state mapping, `Retry-After` parsing and the wait message, the 403 sentence).
      Headless Edge against local Rails (links read from `tmp/letter_opener`), at 1280 and 390 px, no hydration warnings,
      console errors or horizontal overflow, the token never in the console, the title, the SSR HTML or a request other
      than the page GET and the POST body:
      - `/verify-email` (32 checks): SSR neutral with no API call (Rails log), noindex, no canonical, no-referrer; signup →
        garbled link → invalid + Send a new link → email; real link → verified, store updated without a reload, token gone
        from the address bar; reused / reloaded / older link → "already verified"; guest invalid and missing → Log in;
        `#token=` link as a guest (the page GET carries no token); alice opening another account's link stays alice;
        network error → Try again with the kept token.
      - Unverified UI (37 checks): alice has no banner; a new signup gets the banner (also after a reload), notices instead
        of the article / comment / reply forms, closable reply notice; Resend ×3 then 429 "up to 60 minutes", the notice
        sharing the state; a stale "verified" state → the comment / reply / article 403 is shown, one `GET /me`, notices
        back, the comment draft survives, the article form keeps its text with Resend; verifying in another tab → the tab
        clears when visible again and can post; email change → alert, banner with the new address, email to it, the old
        address's link invalid.
      - Password reset (43 checks): login link; client email rule; known and unknown emails give identical pages (only the
        known one gets an email), 429 on the 4th request for one address; reset with the account logged in on two browser
        contexts plus a second tab: client mismatch, a server 422 (body changed on the way) keeps the token usable, mocked
        429 "up to 15 minutes", success → `/login?password_reset=1` as a guest, the second tab sent to `/login` on its next
        request, the other context a guest after reload, old password refused, new one works and the email counts as
        verified, the link again → invalid; guest: no token → incomplete, garbled → invalid → Request a new link,
        `#token=` reset end to end.
      The same three scripts passed against `npm run dev` **and** the production build in workerd (`npm run preview`).
      A repeat of the unverified-UI run in workerd stopped at Resend on Rails' per-IP limit (20 per 15 minutes, used up by
      the runs), as expected. Fixed along the way: Nuxt wrote the token into the SSR payload (`payload.path`), vue-router's
      dev warning printed a `#token=` hash, "Email verification Verify your…" in the 403 alert, and closing the
      `/verify-email` tab right after "Email verified" could end the session (Gotchas).
      **Not checked:** against Render and with real email delivery (Rails side not deployed), an expired token by waiting
      (the expired case is the same 422 as invalid/used), Safari/Firefox, real tab switching (the `visibilitychange` event
      was dispatched by hand), whether production Workers Logs record the token URL (local workerd traces have no URLs).

## Gotchas and open issues
- **Memory:** the machine is very low on memory. Nitro's terser started one worker per core and
  crashed `nuxt build`, so `nitro.minify: false` (the Worker is ~360 KiB gzipped). Stop dev servers
  before building, and kill leftover `wrangler`/`workerd` processes.
- **Ant Design in dev:** `@ant-design-vue/nuxt` adds `ant-design-vue` to `build.transpile`, which
  excludes it from Vite pre-bundling (1,200+ requests, the browser fails to hydrate). An inline
  module in `nuxt.config.ts` keeps it server-only.
- **Hydration:** Ant Design `a-select` ids differ between SSR and client (`rc_select_TEST_OR_SSR`).
  Render selects after mount (see the pagination size changer) or inside `<ClientOnly>`.
- **Router:** active-link matching ignores the query, so pagination links set `aria-current` themselves.
- **Security headers / CSP:** every Nitro response gets `X-Frame-Options: SAMEORIGIN`, nosniff,
  Referrer-Policy, Permissions-Policy and a `frame-ancestors 'self'` CSP (routeRules). In production,
  SSR pages get the full CSP instead: `script-src 'self' 'nonce-…'` (no `'unsafe-inline'`/`'unsafe-eval'`),
  `style-src 'unsafe-inline'` (Ant Design), `img-src 'self' https: data: blob:`, `object-src`/`base-uri 'none'`.
  The nonce goes only on the `<script>` tags in Nuxt's `head`/`bodyAppend`, never on the app markup.
  Consequences: an inline script, `onclick=` attribute, `eval`, a third-party script or a call to another
  origin breaks in `npm run preview`/production but not in `npm run dev` (no CSP there): change
  `server/utils/content-security-policy.ts` deliberately. Relies on SSR streaming being off and on pages
  never being cached (the nonce is per response).
- **Server middleware:** never throw in server middleware. Error rendering re-enters it and hangs;
  return a response instead.
- **Workers runtime:** env vars exist only per request (`useRuntimeConfig(event)`). Nitro adds the
  `no_nodejs_compat_v2` flag. `wrangler deploy` replaces dashboard vars (no `keep_vars`): vars live in
  `wrangler.jsonc` only. Nitro 2 buffers request and response bodies on Workers, hence `server/worker-entry.ts`
  (it imports Nitro's internal `createHandler`: check it when upgrading nitropack).
- **Render free instance:** while spinning up it answers at once with an HTML loading page (not a held request);
  the proxy maps any `text/html` answer to 503. Render's edge cache (`x-cache: hit`) keeps serving
  `public, immutable` images after Rails purged them. `APP_ORIGIN` changes need "Save and deploy".
- **Production data:** a test account `smoketest` (smoketest@example.com, user id 1) exists from the deploy check;
  DEPLOY.md "Known issues" says how to remove a user.
- **Origin:** open `http://localhost:5173`, not `127.0.0.1`, or login gets 403.
- **Rails after a migration:** a Rails server started before a migration keeps the old columns for writes: reads still
  work, but creating a reply answered 500 `can't write unknown attribute 'parent_id'` until Rails was restarted.
- **Nuxt DevTools** (`devtools.enabled`) draws a small floating Nuxt logo at the left edge under `npm run dev`; it shows
  up in screenshots and is not part of the app (absent in `npm run preview`).
- **Vitest:** fails from Git Bash (lowercase `d:` drive loads two copies of Vitest); run it from PowerShell.
- **npm install scripts** (esbuild, workerd, core-js) are blocked by npm and are not needed.
- **Linkify:** markdown-it 15 links `https://…` and emails, not bare `www.` hosts (kept on purpose).
- **Bundle size:** sanitize-html bundles postcss (~60 KB, never called) into the article chunk.
  It could be stubbed in the client build.
- **Not verified:** highlighted code rendered inside workerd. Articles with code blocks can now
  be written in the app; check them in `npm run preview`.
- **Auth limits (step 3):** no proactive refresh before the token expires; the first request after
  15 minutes gets a 401 and is retried after a refresh. Logging out in one tab doesn't update other
  tabs until their next request (401 → refresh fails → /login). A failed refresh in `$api`
  sends the user to /login even on pages that don't need login (decision 2).
- **Header menu:** `a-menu mode="horizontal"` measures itself for the "…" overflow with a
  ResizeObserver, which sometimes re-rendered it mid-hydration ("Hydration children mismatch",
  then `Cannot read properties of null (reading 'nodeType')`, and client navigation broke).
  Fixed with `disabled-overflow` (one item). Re-enable only with that race in mind.
- **Body length:** multipart encoding turns every `
` into `
`, so Rails stores CRLF and
  counts a line break as 2 characters. `bodyLength()` counts the same way (tested against
  FormData). The editor counter uses it.
- **"edited" label:** saving a cover image touches `updated_at` a few ms after `created_at`,
  so the detail page shows "edited" only when they are more than a minute apart.
- **Search input type:** rc-select renders the AutoComplete input as `type="search"`, which the browser
  clears on Escape. HeaderSearch prevents that while the dropdown is open (capture-phase keydown), so the
  first Escape only closes it. Listen for keys on the `a-input` inside AutoComplete, not on
  `a-auto-complete` itself (its `@keydown` is never called).
- **Search highlighting vs Rails:** the highlighter mirrors the README rules (fold accents, word prefixes).
  If Rails tokenizes some text differently (e.g. `node.js`, `C++`), a result can show no mark or a
  different one; the result itself is still right.
- **Hydration checks:** headless Edge through `playwright-core` (`channel: 'msedge'`), installed
  outside the project, against `npm run dev` (Vue logs mismatches there). Wait for
  `#__nuxt.__vue_app__.$nuxt.isHydrating === false`, not `networkidle` (never reached under `npm run dev`).
- **Expected console noise on 404 pages:** a page that fails `validate` (`/articles/abc`) logs `[NUXT_E1005]`
  (also on the live site before slugs), and an SSR 404 opened with `#comments` logs vue-router's
  `R0042 Couldn't find element "#comments"` before the client refetch. Both are harmless.
- **Tokens in URLs and Workers Logs:** `wrangler.jsonc` has `observability.enabled`, and Workers Logs record each request's
  URL. Opening an emailed link (`/verify-email?token=…`, `/reset-password?token=…`) therefore puts the token in
  Cloudflare's logs before any frontend code can remove it (tokens are single use, 24 h / 15 min, and the logs are private
  to the account). The fix is Rails linking with `#token=…`, which browsers never send: the frontend already accepts it
  (`useLinkToken`), so that is a Rails-only change (README "Email verification and password reset", `frontend_url`).
- **Closing a tab during its refresh:** refresh tokens rotate (single use). A tab closed while its start-up
  `POST /auth/refresh` is in flight can lose the rotated cookie; the next refresh (any tab) sends the old one, Rails sees a
  reuse and revokes the session: every tab of that browser is logged out. Seen in the headless checks when the
  `/verify-email` tab was closed right after "Email verified"; that page now shows its result only after the refresh.
  It applies to every page and predates email verification.
- **Rate limits in development:** the counters live in Rails' memory. Repeated check runs can reach the per-IP
  limits (20 per 15 minutes for forgot and resend); restarting Rails resets them.
- **Expected dev console noise on forms:** Ant Design logs `async-validator: [...]` warnings for every failed client rule
  under `npm run dev`.
- **Article page key:** `pages/articles/[id]/index.vue` sets `definePageMeta({ key })` to the numeric id. Removing it
  makes every slug redirect refetch the article (see "Slugs in article URLs").

## Rails files per step (`D:\ROR\blog`, read only; for reference)
- **3:**
  - `app/controllers/api/v1/sessions_controller.rb`, `registrations_controller.rb`
  - `app/controllers/concerns/refresh_token_cookie.rb`, `app/controllers/application_controller.rb`
  - `app/models/access_token.rb`, `refresh_token.rb`, `app/serializers/user_serializer.rb`
  - `config/initializers/auth.rb`
- **4:**
  - `app/controllers/api/v1/articles_controller.rb`, `app/serializers/article_serializer.rb`, `image_urls.rb`
  - `app/models/article.rb`, `app/models/concerns/image_attachment.rb`, `visible.rb`
- **5:**
  - `app/controllers/api/v1/comments_controller.rb`, `profiles_controller.rb`, `passwords_controller.rb`, `users_controller.rb`
  - `app/serializers/comment_serializer.rb`, `user_serializer.rb`
  - `app/models/comment.rb`, `user.rb`, `app/controllers/concerns/paginatable.rb`
- **Replies:** `app/controllers/api/v1/comments_controller.rb` (index threads, create with `parent_id`, update, destroy),
  `app/serializers/comment_serializer.rb` (`call`, `thread`), `app/models/comment.rb` (`attach_to_thread`, `edit`,
  `remove!`, `soft_delete!`, the `comments_count` callbacks), README "Comments and replies" and "JSON shapes"
- **6:** `config/initializers/auth.rb` (`APP_ORIGIN`), `config/environments/production.rb` (`assume_ssl`, no
  `config.hosts`), `render.yaml`, `README.md` ("Deploying to Render", "The Worker proxy")
