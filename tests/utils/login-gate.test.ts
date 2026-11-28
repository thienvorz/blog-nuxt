import { describe, expect, it, vi } from 'vitest'

import { createLoginGate } from '../../app/utils/login-gate'

function setup(initial: 'unknown' | 'guest' | 'user') {
  let status = initial
  let known!: () => void
  const whenKnown = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        known = resolve
      }),
  )
  const toLogin = vi.fn(async () => {})
  const pass = createLoginGate({
    isKnown: () => status !== 'unknown',
    isLoggedIn: () => status === 'user',
    whenKnown,
    toLogin,
  })
  function resolveAuth(to: 'guest' | 'user') {
    status = to
    known()
  }
  return { pass, whenKnown, toLogin, resolveAuth }
}

describe('createLoginGate', () => {
  it('lets a logged-in user through at once', async () => {
    const { pass, whenKnown, toLogin } = setup('user')
    expect(await pass()).toBe(true)
    expect(whenKnown).not.toHaveBeenCalled()
    expect(toLogin).not.toHaveBeenCalled()
  })

  it('sends a guest to the login page', async () => {
    const { pass, toLogin } = setup('guest')
    expect(await pass()).toBe(false)
    expect(toLogin).toHaveBeenCalledOnce()
  })

  it('waits for auth when it is unknown (a click right after hydration), then decides', async () => {
    const { pass, whenKnown, resolveAuth, toLogin } = setup('unknown')
    const result = pass()
    expect(whenKnown).toHaveBeenCalledOnce()
    resolveAuth('user')
    expect(await result).toBe(true)
    expect(toLogin).not.toHaveBeenCalled()
  })

  it('ignores more clicks while waiting, and the action runs once', async () => {
    const { pass, whenKnown, resolveAuth } = setup('unknown')
    const first = pass()
    expect(await pass()).toBe(false)
    expect(await pass()).toBe(false)
    expect(whenKnown).toHaveBeenCalledOnce()
    resolveAuth('guest')
    expect(await first).toBe(false)
  })

  it('works again after the wait is over', async () => {
    const { pass, resolveAuth } = setup('unknown')
    const first = pass()
    resolveAuth('user')
    await first
    expect(await pass()).toBe(true)
  })
})
