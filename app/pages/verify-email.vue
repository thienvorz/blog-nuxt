<script setup lang="ts">
import { until } from '@vueuse/core'

// /verify-email?token=... (or #token=...): the link in the verification email
// (valid 24 hours, once). The token is posted to POST /api/v1/email/verify.
//
// - Only on the client, after mount. SSR is anonymous and must never call it,
//   also so that link scanners fetching the URL don't use the token up. The
//   server and hydration render "Verifying your email…".
// - The token is read once, removed from the address bar and kept in this
//   component's memory only (useLinkToken): never rendered, logged or put in
//   the title. A reload therefore says "open the link again" (the email
//   still has it).
// - Works for guests and logged-in users alike, whoever the link was for.
//   After the answer the page waits until auth is known and, if logged in,
//   fetches /me again: the banner and the restrictions go away, and the
//   wording of a failed link depends on whether this account is verified.
// - The result is shown only after that, so "Verifying…" lasts until the
//   startup refresh is done: people close this tab as soon as they read
//   "Email verified", and a tab closed while its refresh is in flight can
//   lose the rotated cookie, which ends the session in every tab (MIGRATION.md
//   "Gotchas").
usePageSeo(() => ({ title: 'Verify your email', path: '/verify-email', noindex: true }))
const linkToken = useLinkToken()

type State = 'verifying' | 'verified' | 'invalid' | 'missing' | 'error'

const auth = useAuthStore()
const verification = useEmailVerificationStore()
const { $api } = useNuxtApp()

const state = ref<State>('verifying')
const errorMessage = ref('')
const retrying = ref(false)
// Auth is known and /me was fetched again after the answer.
const accountChecked = ref(false)

let token: string | null = null

async function checkAccount() {
  await until(() => auth.isKnown).toBe(true)
  await verification.refreshUser()
  accountChecked.value = true
}

async function verify() {
  if (!token) return
  let result: 'verified' | 'invalid'
  try {
    await $api('/email/verify', { method: 'POST', body: { token } })
    result = 'verified'
  } catch (error) {
    const apiError = toApiError(error)
    if (verifyOutcome(apiError) === 'error') {
      // Network, Rails asleep...: the token is kept for Retry.
      errorMessage.value = apiError.message
      state.value = 'error'
      return
    }
    result = 'invalid'
  }
  token = null
  await checkAccount()
  state.value = result
}

async function retry() {
  retrying.value = true
  try {
    await verify()
  } finally {
    retrying.value = false
  }
}

onMounted(async () => {
  token = await linkToken.take()
  if (token) {
    await verify()
  } else {
    await checkAccount()
    state.value = 'missing'
  }
})

// A link that didn't work, for a logged-in user whose address is verified
// anyway (used twice, or an older link).
const alreadyVerified = computed(
  () => (state.value === 'invalid' || state.value === 'missing') && accountChecked.value && auth.isLoggedIn && !verification.unverified,
)
</script>

<template>
  <div class="verify-page">
    <a-card>
      <a-result v-if="state === 'verifying'" title="Verifying your email…">
        <template #icon><a-spin size="large" /></template>
      </a-result>

      <a-result
        v-else-if="state === 'verified'"
        status="success"
        title="Email verified"
        sub-title="Thanks! You can now write articles and comments."
      >
        <template #extra>
          <LinkButton to="/articles/new" type="primary">Write an article</LinkButton>
          <LinkButton to="/articles">Browse articles</LinkButton>
        </template>
      </a-result>

      <a-result v-else-if="alreadyVerified" status="success" title="Your email address is already verified">
        <template #subTitle>
          {{ auth.user?.email }} is verified, so this link is no longer needed.
        </template>
        <template #extra>
          <LinkButton to="/articles/new" type="primary">Write an article</LinkButton>
          <LinkButton to="/articles">Browse articles</LinkButton>
        </template>
      </a-result>

      <a-result
        v-else-if="state === 'invalid' || state === 'missing'"
        status="warning"
        :title="state === 'invalid' ? 'This link is invalid or has expired' : 'This link is incomplete'"
      >
        <template #subTitle>
          <template v-if="state === 'invalid'">
            Verification links work once, for 24 hours, and only for the address they were sent to.
          </template>
          <template v-else>
            Open the link from your email again. It is removed from the address bar once this page opens, so reloading
            doesn't work.
          </template>
        </template>
        <template v-if="accountChecked" #extra>
          <template v-if="verification.unverified">
            <p class="verify-hint">We can send a new link to {{ auth.user?.email }}.</p>
            <ResendVerificationButton label="Send a new link" type="primary" size="middle" />
          </template>
          <template v-else-if="auth.status === 'guest'">
            <p class="verify-hint">Log in to request a new link.</p>
            <LinkButton to="/login" type="primary">Log in</LinkButton>
          </template>
        </template>
      </a-result>

      <a-result v-else status="error" title="Your email could not be verified" :sub-title="errorMessage">
        <template #extra>
          <a-button type="primary" :loading="retrying" @click="retry">Try again</a-button>
        </template>
      </a-result>
    </a-card>
  </div>
</template>

<style scoped>
.verify-page {
  max-width: 560px;
  margin: 24px auto 0;
}
.verify-hint {
  margin: 0 0 12px;
}
</style>
