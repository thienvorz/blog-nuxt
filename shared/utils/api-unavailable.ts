// "Rails didn't answer" (as opposed to "Rails answered with an error"), shared
// by the proxy (server/utils/rails-proxy.ts) and the pages. On Render's free
// plan the API sleeps after 15 minutes without traffic and takes about a
// minute to wake, so this is usually a cold start, not an outage.

export const WAKING_UP_MESSAGE = 'The server is waking up, please retry in a moment.'

// 502: Rails unreachable; 503: Render's loading page (or Rails unavailable);
// 504: no response before the proxy's timeout. All three mean "try again soon".
export function isUnavailableStatus(status: number | null | undefined): boolean {
  return status === 502 || status === 503 || status === 504
}
