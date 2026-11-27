import { isUnavailableStatus } from '#shared/utils/api-unavailable'

// Sets the HTTP status of the server-rendered response (e.g. 404 for an
// article that doesn't exist), so crawlers don't index error pages as 200.
// No-op in the browser.
export function useSsrStatus(statusCode: number) {
  if (!import.meta.server) return
  const event = useRequestEvent()
  if (event) setResponseStatus(event, statusCode)
}

// Wake-up wait for the "waking up" response, in seconds (matches the proxy's).
const RETRY_AFTER_SECONDS = '30'

// The status for a page whose main fetch failed: the API's own status (404,
// 500...), or 503 + Retry-After when Rails didn't answer (502/503/504: Render
// is waking up), so crawlers come back later instead of dropping the page.
export function useSsrErrorStatus(error: unknown) {
  if (!import.meta.server) return
  const status = toApiError(error).status
  if (isUnavailableStatus(status)) {
    useSsrStatus(503)
    useResponseHeader('retry-after').value = RETRY_AFTER_SECONDS
    useResponseHeader('cache-control').value = 'no-store'
  } else {
    useSsrStatus(status ?? 502)
  }
}
