// Sets the HTTP status of the server-rendered response (e.g. 404 for an
// article that doesn't exist), so crawlers don't index error pages as 200.
// No-op in the browser.
export function useSsrStatus(statusCode: number) {
  if (!import.meta.server) return
  const event = useRequestEvent()
  if (event) setResponseStatus(event, statusCode)
}
