// For the pages opened from an emailed link with a token (/verify-email,
// /reset-password: ?token=..., or #token=...). The token is a credential:
//
//   const linkToken = useLinkToken()
//   onMounted(async () => { token = await linkToken.take() })
//
// - No Referer leaves these pages (<meta name="referrer" content="no-referrer">).
// - SSR: Nuxt writes the request URL, query included, into the payload
//   (`payload.path`) of the HTML. Only the path is written here; on the
//   client Nuxt uses that path only when it differs from the address bar's
//   (and appends the address bar's query itself), so nothing changes.
// - A #token= hash never reaches the router: plugins/link-token.client.ts
//   moves it out of the address before the router starts (stashLinkTokenHash).
//   Otherwise Nuxt's scroll handling passes "#token=..." to vue-router as a
//   CSS selector, which logs it in a warning.
// - `take()` (client, after mount) reads the token once and removes ?token=
//   from the address bar (router.replace: no history entry keeps it). The
//   caller keeps it in component memory only: never render, log or report it.
//   A reload then has no token: "open the link from your email again".

export const LINK_TOKEN_PATHS = ['/verify-email', '/reset-password']

// The raw hash taken out of the address, until take() reads it.
let stashedHash: string | null = null

// Client only, before the router reads window.location.
export function stashLinkTokenHash() {
  const { pathname, search, hash } = window.location
  if (!LINK_TOKEN_PATHS.includes(pathname) || !hasLinkToken({}, hash)) return
  // Raw, not decoded: takeLinkToken decodes it.
  stashedHash = hash
  window.history.replaceState(window.history.state, '', pathname + search)
}

export function useLinkToken() {
  const route = useRoute()
  const router = useRouter()

  useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }] })

  if (import.meta.server) useNuxtApp().payload.path = route.path

  async function take(): Promise<string | null> {
    // window.location.hash: raw, unlike route.hash (see takeLinkToken). Only
    // set here if the page was reached without a full load.
    const rawHash = stashedHash ?? window.location.hash
    stashedHash = null
    const link = takeLinkToken(route.query, rawHash)
    const hashInAddress = hasLinkToken({}, window.location.hash)
    if ('token' in route.query || hashInAddress) {
      await router.replace({ query: link.query, hash: hashInAddress ? '' : route.hash })
    }
    return link.token
  }

  return { take }
}
