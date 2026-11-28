import { message } from 'ant-design-vue'

import type { User } from '~/types'

// The signed-in user's email verification, shared by the banner, the notices
// in the forms and /verify-email.
//
// - `unverified`: logged in with email_verified_at null. False while auth is
//   unknown (SSR, hydration), so nothing that depends on it renders there.
// - `refreshUser()`: GET /me into the auth store, e.g. after verifying (maybe
//   in another tab) or a 403 errors.email_verification. Concurrent calls
//   share one request.
// - `resend()`: POST /me/email_verification. One state for the whole app, so
//   every Resend button on the page shows the same result. A 422 "already
//   verified" refetches the user instead (the banner goes away).
export type ResendStatus = 'idle' | 'sending' | 'sent' | 'error'

export const useEmailVerificationStore = defineStore('email-verification', () => {
  const { $api } = useNuxtApp()
  const auth = useAuthStore()

  const unverified = computed(() => auth.isLoggedIn && isUnverified(auth.user))

  const resendStatus = ref<ResendStatus>('idle')
  // The error to show (429 with its wait, network...), '' otherwise.
  const resendError = ref('')

  // Another user, or another address (a link was sent to the new one): the
  // last result no longer applies.
  watch([() => auth.user?.id, () => auth.user?.email], () => {
    resendStatus.value = 'idle'
    resendError.value = ''
  })

  let refreshing: Promise<void> | null = null

  // Failures are ignored: the state just stays as it was (a 401 already sent
  // the user to /login through $api).
  function refreshUser(): Promise<void> {
    if (import.meta.server || !auth.isLoggedIn) return Promise.resolve()
    refreshing ??= $api<User>('/me')
      .then(
        (user) => {
          // Not if someone else logged in meanwhile.
          if (auth.user?.id === user.id) auth.setUser(user)
        },
        () => {},
      )
      .finally(() => {
        refreshing = null
      })
    return refreshing
  }

  async function resend() {
    if (resendStatus.value === 'sending' || !auth.isLoggedIn) return
    const userId = auth.user?.id
    resendStatus.value = 'sending'
    resendError.value = ''
    try {
      await $api<{ message: string }>('/me/email_verification', { method: 'POST' })
      if (auth.user?.id === userId) resendStatus.value = 'sent'
    } catch (error) {
      if (auth.user?.id !== userId) return
      const apiError = toApiError(error)
      if (apiError.status === 422 && 'email' in apiError.errors) {
        resendStatus.value = 'idle'
        message.success('Your email address is already verified.')
        await refreshUser()
        return
      }
      resendStatus.value = 'error'
      resendError.value = apiError.message
    }
  }

  return { unverified, resendStatus, resendError, refreshUser, resend }
})
