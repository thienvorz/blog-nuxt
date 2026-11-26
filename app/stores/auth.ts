import type { User } from '~/types'

// Who is using the app.
//
// - 'unknown': not decided yet. This is ALWAYS the state during SSR and
//   while the client hydrates: the server renders every page as an anonymous
//   visitor and never sees the user's tokens. Anything that depends on login
//   (header user menu, edit buttons, comment form) renders a neutral
//   placeholder in this state, identically on server and client, so hydration
//   never mismatches.
// - 'guest' / 'authenticated': decided on the client after hydration
//   (plugins/auth.client.ts).
//
// Step 1 only knows 'unknown' and 'guest'. Step 3 adds the session: the access
// token in memory (never localStorage or a readable cookie), restored with
// POST /api/v1/auth/refresh.
export type AuthStatus = 'unknown' | 'guest' | 'authenticated'

export const useAuthStore = defineStore('auth', () => {
  const status = ref<AuthStatus>('unknown')
  const user = ref<User | null>(null)

  const isKnown = computed(() => status.value !== 'unknown')
  const isLoggedIn = computed(() => status.value === 'authenticated' && user.value !== null)

  function setGuest() {
    status.value = 'guest'
    user.value = null
  }

  // Compares ids, so it works for an article's user_id or author.id.
  function isAuthor(userId: number): boolean {
    return user.value !== null && user.value.id === userId
  }

  return { status, user, isKnown, isLoggedIn, setGuest, isAuthor }
})
