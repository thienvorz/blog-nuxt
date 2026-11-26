import { railsTarget, isRailsPath } from '../utils/rails-target'

// Forwards /api/** and /rails/active_storage/** to Rails, so the browser only
// ever talks to this origin. That is required, not just convenient: the Rails
// API has no CORS setup, and the refresh-token cookie is SameSite=Strict with
// Path=/api/v1/auth, so it only works when the API is same-origin.
//
// Runs in Node (`npm run dev`) and in the Workers runtime (`npm run preview`,
// production). Server-side $fetch('/api/...') during SSR goes through here too
// (Nitro calls its own handlers in-process), without the visitor's cookies.
//
// Passed through unchanged, as the Rails README requires:
// - method and body (JSON and multipart uploads; Nitro buffers the body, which
//   is fine for Rails' 5 MB image limit);
// - Cookie (the refresh token, sent by the browser only to /api/v1/auth/*),
//   Origin (Rails checks it on login, signup, refresh and logout) and
//   Authorization (the Bearer access token);
// - every Set-Cookie of the response, as separate headers.
// Host is replaced by Rails' own host (like Vite's changeOrigin), and
// redirects are returned to the browser instead of being followed here.
export default defineEventHandler(async (event) => {
  if (!isRailsPath(event.path)) return

  const { railsUrl } = useRuntimeConfig(event)
  const target = railsTarget(event.path, railsUrl)
  if (!target) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  }

  try {
    return await proxyRequest(event, target, {
      // h3 drops Accept from the forwarded headers; keep the browser's.
      headers: { accept: getRequestHeader(event, 'accept') ?? 'application/json' },
      fetchOptions: { redirect: 'manual' },
    })
  } catch (error) {
    // Rails is down or unreachable. Answer in Rails' error format, so the UI
    // shows it like any other API error.
    console.error(`[rails-proxy] ${event.method} ${new URL(target).pathname} failed:`, error)
    setResponseStatus(event, 502, 'Bad Gateway')
    return { errors: { base: ['The API server is not reachable. Please try again later.'] } }
  }
})
