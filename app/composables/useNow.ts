// The "now" relative times are measured against (<RelativeTime>).
//
// The server's Date.now() goes into the SSR payload (useState), so the
// hydrating client renders exactly the same "2 hours ago" as the server. After
// mounting, it switches to the browser's clock and ticks once a minute (one
// timer for the whole app, however many components use it).
let timer: ReturnType<typeof setInterval> | undefined

export function useNow() {
  const now = useState('relative-time-now', () => Date.now())
  if (import.meta.client) {
    onMounted(() => {
      now.value = Date.now()
      timer ??= setInterval(() => {
        now.value = Date.now()
      }, 60_000)
    })
  }
  return readonly(now)
}
