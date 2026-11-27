// Optional keep-awake ping for the Rails API on Render's free plan, which
// spins down after 15 minutes without inbound traffic and takes about a
// minute to wake. A Cloudflare Cron Trigger ("triggers.crons" in
// wrangler.jsonc, every 14 minutes) runs this Worker's scheduled handler,
// which Nitro passes on as the `cloudflare:scheduled` hook; we then GET /up.
//
// Cost: an always-awake free instance uses Render's free instance hours
// (750 per workspace per month; ~720-744 for one service running all month).
// When they run out, Render suspends ALL free services of the workspace until
// the next month. See DEPLOY.md "Keep-awake cron".
//
// To turn it off: set "crons": [] in wrangler.jsonc and deploy (an empty list
// removes the trigger; deleting the key would leave the old trigger in place).
// This plugin then never runs.
//
// /up is Rails' health check: it boots the app but doesn't query the
// database, so Neon can still suspend its compute when idle.
const PING_TIMEOUT_MS = 90_000

interface ScheduledEnv {
  NUXT_RAILS_URL?: string
}

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('cloudflare:scheduled', async ({ controller, env }) => {
    const railsUrl = (env as ScheduledEnv).NUXT_RAILS_URL || useRuntimeConfig().railsUrl
    const url = new URL('/up', railsUrl).href
    const started = Date.now()
    try {
      const response = await fetch(url, {
        headers: { 'user-agent': 'blog-nuxt keep-awake (Cloudflare Cron Trigger)' },
        signal: AbortSignal.timeout(PING_TIMEOUT_MS),
      })
      await response.body?.cancel()
      // Shows up in `wrangler tail` and Workers Logs.
      console.log(`[keep-awake] ${controller.cron}: GET ${url} → ${response.status} in ${Date.now() - started} ms`)
    } catch (error) {
      console.error(`[keep-awake] ${controller.cron}: GET ${url} failed after ${Date.now() - started} ms:`, error)
    }
  })
})
