// Takes a #token= hash out of the address of /verify-email and
// /reset-password before the router reads it (composables/useLinkToken.ts).
// Order -25: before nuxt:router (enforce 'pre' = -20), after the payload
// revivers (-30).
export default defineNuxtPlugin({
  name: 'link-token',
  order: -25,
  setup() {
    stashLinkTokenHash()
  },
})
