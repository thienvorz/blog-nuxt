import { describe, expect, it } from 'vitest'

import {
  hasLinkToken,
  isEmailVerificationError,
  isUnverified,
  resetOutcome,
  takeLinkToken,
  verifyOutcome,
} from '../../app/utils/email-verification'

const err = (status: number | null, errors: Record<string, string[]> = {}) => ({ status, errors })

describe('takeLinkToken', () => {
  it('takes the token from the query and strips it, keeping other parameters', () => {
    expect(takeLinkToken({ token: 'abc+/=', utm: 'x' }, '')).toEqual({ token: 'abc+/=', query: { utm: 'x' } })
  })

  it('takes the token from the hash, form-decoded like URI.encode_www_form', () => {
    // %2B is "+", %2F "/", %3D "=", and a bare "+" is a space.
    expect(takeLinkToken({}, '#token=eyJ%2Bab%2Fc%3D%3D--d+e')).toEqual({
      token: 'eyJ+ab/c==--d e',
      query: {},
    })
  })

  it('accepts a hash without the leading #', () => {
    expect(takeLinkToken({}, 'token=abc').token).toBe('abc')
  })

  it('prefers the query', () => {
    expect(takeLinkToken({ token: 'fromquery' }, '#token=fromhash')).toEqual({
      token: 'fromquery',
      query: {},
    })
  })

  it('a bad token key in the query is not overridden by the hash', () => {
    expect(takeLinkToken({ token: '' }, '#token=fromhash')).toEqual({ token: null, query: {} })
  })

  it('treats a missing, empty, repeated or null token as no token, and drops the key from the query', () => {
    expect(takeLinkToken({}, '')).toEqual({ token: null, query: {} })
    expect(takeLinkToken({ token: '' }, '')).toEqual({ token: null, query: {} })
    expect(takeLinkToken({ token: null }, '')).toEqual({ token: null, query: {} })
    expect(takeLinkToken({ token: ['a', 'b'] }, '')).toEqual({ token: null, query: {} })
    expect(takeLinkToken({}, '#token=a&token=b')).toEqual({ token: null, query: {} })
    expect(takeLinkToken({}, '#token=')).toEqual({ token: null, query: {} })
  })

  it('leaves an unrelated hash alone', () => {
    expect(takeLinkToken({ token: 'abc' }, '#comments')).toEqual({ token: 'abc', query: {} })
  })
})

describe('hasLinkToken', () => {
  it('sees a token key in the query or the hash, even an empty one', () => {
    expect(hasLinkToken({ token: 'a' }, '')).toBe(true)
    expect(hasLinkToken({ token: '' }, '')).toBe(true)
    expect(hasLinkToken({}, '#token=a')).toBe(true)
    expect(hasLinkToken({}, '#token')).toBe(true)
    expect(hasLinkToken({ page: '2' }, '#comments')).toBe(false)
    expect(hasLinkToken({}, '')).toBe(false)
  })
})

describe('isUnverified', () => {
  it('is true only for a user whose email_verified_at is null', () => {
    expect(isUnverified({ email_verified_at: null })).toBe(true)
    expect(isUnverified({ email_verified_at: '2026-11-28T10:00:00.000Z' })).toBe(false)
    expect(isUnverified(null)).toBe(false)
    expect(isUnverified(undefined)).toBe(false)
  })
})

describe('isEmailVerificationError', () => {
  it('is a 403 with errors.email_verification', () => {
    expect(isEmailVerificationError(err(403, { email_verification: ['Verify your email address to create articles and comments'] }))).toBe(true)
  })

  it('is not another 403, or another status with that key', () => {
    expect(isEmailVerificationError(err(403, { base: ['You are not allowed to perform this action'] }))).toBe(false)
    expect(isEmailVerificationError(err(422, { email_verification: ['x'] }))).toBe(false)
    expect(isEmailVerificationError(err(null))).toBe(false)
  })
})

describe('verifyOutcome', () => {
  it('a bad, expired or used token (422) or a missing one (400) is invalid', () => {
    expect(verifyOutcome(err(422, { token: ['is invalid or has expired'] }))).toBe('invalid')
    expect(verifyOutcome(err(400, { token: ['is missing'] }))).toBe('invalid')
  })

  it('anything else can be retried', () => {
    for (const status of [null, 429, 500, 502, 503, 504]) expect(verifyOutcome(err(status))).toBe('error')
  })
})

describe('resetOutcome', () => {
  it('a bad token is an invalid link', () => {
    expect(resetOutcome(err(422, { token: ['is invalid or has expired'] }))).toBe('invalid-link')
    expect(resetOutcome(err(400, { token: ['is missing'] }))).toBe('invalid-link')
  })

  it('password errors, 429 and the rest stay in the form (the token still works)', () => {
    expect(resetOutcome(err(422, { password_confirmation: ["doesn't match Password"] }))).toBe('form')
    expect(resetOutcome(err(422, { password: ['is too short (minimum is 8 characters)'] }))).toBe('form')
    expect(resetOutcome(err(429, { base: ['Too many requests: try again later'] }))).toBe('form')
    expect(resetOutcome(err(null))).toBe('form')
    expect(resetOutcome(err(500))).toBe('form')
  })
})
