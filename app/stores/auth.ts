import type { LoginParams, PasswordParams, SessionResponse, SignupParams, User } from '~/types'

// Who is using the app, and the session.
//
// - 'unknown': not decided yet. This is ALWAYS the state during SSR and
//   while the client hydrates: the server renders every page as an anonymous
//   visitor and never sees the user's tokens. Anything that depends on login
//   (header user menu, edit buttons, comment form) renders a neutral
//   placeholder in this state, identically on server and client, so hydration
//   never mismatches.
// - 'guest' / 'authenticated': decided on the client after hydration by one
//   POST /auth/refresh (plugins/auth.client.ts), or by login/signup/logout.
//
// The access token lives only in this store's memory. It is deliberately not
// part of the store's state: state is serialized into the SSR payload and
// shown in devtools snapshots. It is never written to localStorage or a
// readable cookie. The refresh token is an httpOnly cookie JavaScript never
// sees; reloading the page gets a new access token from it.
export type AuthStatus = 'unknown' | 'guest' | 'authenticated'

export const useAuthStore = defineStore('auth', () => {
  const status = ref<AuthStatus>('unknown')
  const user = ref<User | null>(null)

  let accessToken: string | null = null
  // The refresh in flight, shared by everyone who asks for one meanwhile.
  let refreshing: Promise<boolean> | null = null

  const isKnown = computed(() => status.value !== 'unknown')
  const isLoggedIn = computed(() => status.value === 'authenticated' && user.value !== null)

  // The auth endpoints use the cookie (and Origin), never the Bearer token,
  // so they bypass $api and its 401 → refresh → retry logic.
  const authFetch = $fetch.create({ baseURL: '/api/v1', headers: { Accept: 'application/json' } })

  function getAccessToken(): string | null {
    return accessToken
  }

  function setSession(session: SessionResponse) {
    accessToken = session.access_token
    user.value = session.user
    status.value = 'authenticated'
  }

  // After PATCH /me: the user changed, the session did not.
  function setUser(newUser: User) {
    user.value = newUser
  }

  function clear() {
    accessToken = null
    user.value = null
    status.value = 'guest'
  }

  // POST /auth/refresh: a new access token (and a rotated cookie). Resolves
  // true on success. On any failure (401: the session is over; or the API is
  // unreachable) the user becomes a guest. Concurrent callers share one
  // request; other tabs wait for the session lock.
  function refresh(): Promise<boolean> {
    if (import.meta.server) return Promise.resolve(false)
    refreshing ??= withSessionLock(() => authFetch<SessionResponse>('/auth/refresh', { method: 'POST' }))
      .then(
        (session) => {
          setSession(session)
          return true
        },
        () => {
          clear()
          return false
        },
      )
      .finally(() => {
        refreshing = null
      })
    return refreshing
  }

  // Login and signup wait for a refresh in flight (the one at app start), so
  // its late result cannot overwrite the new session. Errors are thrown to
  // the form (toApiError).
  async function login(params: LoginParams) {
    await refreshing
    const session = await withSessionLock(() =>
      authFetch<SessionResponse>('/login', { method: 'POST', body: params }),
    )
    setSession(session)
  }

  async function signup(params: SignupParams) {
    await refreshing
    const session = await withSessionLock(() =>
      authFetch<SessionResponse>('/signup', { method: 'POST', body: { user: params } }),
    )
    setSession(session)
  }

  // DELETE /auth/logout revokes this session and clears the cookie (always
  // 204). This tab forgets the session either way; false means the request
  // failed, so the cookie may still log the user back in on the next reload.
  async function logout(): Promise<boolean> {
    await refreshing
    try {
      await withSessionLock(() => authFetch('/auth/logout', { method: 'DELETE' }))
      return true
    } catch {
      return false
    } finally {
      clear()
    }
  }

  // A Bearer request that also replaces or clears the refresh cookie (the
  // password change and "log out everywhere"). It runs under the session lock
  // like a refresh: a refresh in another tab that carried the old cookie
  // would fail and clear the new cookie. It cannot go through $api, whose
  // 401 → refresh would wait for the lock this request holds; so it does the
  // same retry itself, outside the lock. If the refresh fails the user is a
  // guest and the 401 is thrown.
  async function cookieRequest<T>(path: string, options: { method: 'PATCH' | 'DELETE'; body?: Record<string, unknown> }): Promise<T> {
    await refreshing
    const send = () =>
      withSessionLock(() =>
        authFetch<T>(path, { ...options, headers: { Authorization: `Bearer ${accessToken ?? ''}` } }),
      )
    try {
      return await send()
    } catch (error) {
      const status = (error as { response?: { status?: number } } | null)?.response?.status
      if (status !== 401 || !(await refresh())) throw error
      return send()
    }
  }

  // PATCH /me/password. Rails revokes every session of the user, including
  // this one, and answers with a new session (and cookie), adopted at once.
  // Errors (422 current_password / password / password_confirmation) are
  // thrown to the form.
  async function changePassword(params: PasswordParams) {
    const session = await cookieRequest<SessionResponse>('/me/password', { method: 'PATCH', body: { ...params } })
    setSession(session)
  }

  // DELETE /auth/sessions: every session of the user ends, this one too.
  // On failure the user stays logged in and the error is thrown.
  async function logoutEverywhere() {
    await cookieRequest('/auth/sessions', { method: 'DELETE' })
    clear()
  }

  // Compares ids, so it works for an article's user_id or author.id.
  function isAuthor(userId: number): boolean {
    return user.value !== null && user.value.id === userId
  }

  return {
    status,
    user,
    isKnown,
    isLoggedIn,
    getAccessToken,
    setSession,
    setUser,
    clear,
    refresh,
    login,
    signup,
    logout,
    changePassword,
    logoutEverywhere,
    isAuthor,
  }
})
