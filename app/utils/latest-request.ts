// "Only the latest request counts", for searches as you type: starting a
// request aborts the previous one (AbortController), and a response that
// arrives after a newer request started is reported as stale, even if the
// task ignored the abort signal. So an older, slower response can never
// overwrite a newer result.
//
//   const latest = createLatestRequest()
//   const result = await latest.run((signal) => $api('/articles', { query, signal }))
//   if (result.status === 'stale') return
export type LatestResult<T> = { status: 'ok'; value: T } | { status: 'error'; error: unknown } | { status: 'stale' }

export interface LatestRequest {
  run<T>(task: (signal: AbortSignal) => Promise<T>): Promise<LatestResult<T>>
  // Abort the request in flight; its result will be stale.
  cancel(): void
}

export function createLatestRequest(): LatestRequest {
  let generation = 0
  let controller: AbortController | null = null

  function cancel() {
    generation++
    controller?.abort()
    controller = null
  }

  async function run<T>(task: (signal: AbortSignal) => Promise<T>): Promise<LatestResult<T>> {
    cancel()
    const mine = generation
    const own = new AbortController()
    controller = own
    try {
      const value = await task(own.signal)
      return mine === generation ? { status: 'ok', value } : { status: 'stale' }
    } catch (error) {
      // Aborted requests reject too; they are stale by definition.
      return mine === generation ? { status: 'error', error } : { status: 'stale' }
    } finally {
      if (controller === own) controller = null
    }
  }

  return { run, cancel }
}
