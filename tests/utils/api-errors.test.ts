import { describe, expect, it } from 'vitest'

import { formErrors, parseRetryAfter, rateLimitMessage, toApiError } from '../../app/utils/api-errors'

describe('formErrors', () => {
  const FIELDS = ['username', 'email', 'password', 'password_confirmation']

  it('puts field messages next to their fields as full messages', () => {
    expect(
      formErrors(
        {
          email: ['has already been taken'],
          password_confirmation: ["doesn't match Password"],
          username: ['is too short (minimum is 3 characters)', 'may only contain letters, digits and underscores'],
        },
        FIELDS,
      ),
    ).toEqual({
      fields: {
        email: 'Email has already been taken',
        password_confirmation: "Password confirmation doesn't match Password",
        username: 'Username is too short (minimum is 3 characters). Username may only contain letters, digits and underscores',
      },
      form: [],
    })
  })

  it('puts base and unknown fields above the form', () => {
    expect(formErrors({ base: ['Invalid email or password'], user: ['is missing'] }, FIELDS)).toEqual({
      fields: {},
      form: ['Invalid email or password', 'User is missing'],
    })
  })
})

describe('the unverified-email 403', () => {
  const error = {
    statusCode: 403,
    data: { errors: { email_verification: ['Verify your email address to create articles and comments'] } },
  }

  it('is shown as the sentence Rails sends, without the key', () => {
    expect(toApiError(error).message).toBe('Verify your email address to create articles and comments')
    expect(formErrors(error.data.errors, ['title', 'body'])).toEqual({
      fields: {},
      form: ['Verify your email address to create articles and comments'],
    })
  })
})

describe('toApiError for the auth endpoints', () => {
  it('shows a wrong login as the base message', () => {
    const error = { statusCode: 401, data: { errors: { base: ['Invalid email or password'] } } }
    expect(toApiError(error)).toMatchObject({ status: 401, message: 'Invalid email or password' })
  })

  it('keeps 422 details for the fields', () => {
    const error = { statusCode: 422, data: { errors: { email: ['has already been taken'] } } }
    expect(toApiError(error)).toEqual({
      status: 422,
      errors: { email: ['has already been taken'] },
      message: 'Please fix the errors below.',
      retryAfter: null,
    })
  })
})

describe('rate limits (429 + Retry-After)', () => {
  // ofetch's FetchError: the Response (with its Headers) is error.response.
  const rateLimited = (retryAfter?: string) => ({
    statusCode: 429,
    response: { status: 429, headers: new Headers(retryAfter === undefined ? {} : { 'Retry-After': retryAfter }) },
    data: { errors: { base: ['Too many requests: try again later'] } },
  })

  it('parses Retry-After as whole seconds only', () => {
    expect(parseRetryAfter('3600')).toBe(3600)
    expect(parseRetryAfter(' 900 ')).toBe(900)
    expect(parseRetryAfter('0')).toBe(0)
    expect(parseRetryAfter(null)).toBeNull()
    expect(parseRetryAfter(undefined)).toBeNull()
    expect(parseRetryAfter('')).toBeNull()
    expect(parseRetryAfter('-5')).toBeNull()
    expect(parseRetryAfter('1.5')).toBeNull()
    expect(parseRetryAfter('Wed, 21 Oct 2026 07:28:00 GMT')).toBeNull()
    expect(parseRetryAfter('99999999999999999999')).toBeNull()
  })

  it('says how long to wait, in whole minutes rounded up, as an upper bound', () => {
    expect(rateLimitMessage(3600)).toBe('Too many requests. Please try again in up to 60 minutes.')
    expect(rateLimitMessage(900)).toBe('Too many requests. Please try again in up to 15 minutes.')
    expect(rateLimitMessage(61)).toBe('Too many requests. Please try again in up to 2 minutes.')
    expect(rateLimitMessage(60)).toBe('Too many requests. Please try again in up to 1 minute.')
    expect(rateLimitMessage(5)).toBe('Too many requests. Please try again in up to 1 minute.')
    expect(rateLimitMessage(0)).toBe('Too many requests. Please try again in up to 1 minute.')
    expect(rateLimitMessage(null)).toBe('Too many requests. Please try again later.')
  })

  it('toApiError uses the header for the message and keeps the seconds', () => {
    expect(toApiError(rateLimited('3600'))).toEqual({
      status: 429,
      errors: { base: ['Too many requests: try again later'] },
      message: 'Too many requests. Please try again in up to 60 minutes.',
      retryAfter: 3600,
    })
  })

  it('toApiError without a usable header still says to wait', () => {
    expect(toApiError(rateLimited())).toMatchObject({ message: 'Too many requests. Please try again later.', retryAfter: null })
    expect(toApiError(rateLimited('soon'))).toMatchObject({ message: 'Too many requests. Please try again later.', retryAfter: null })
  })

  it('other errors have no retryAfter', () => {
    expect(toApiError({ statusCode: 500 }).retryAfter).toBeNull()
    expect(toApiError(new Error('offline')).retryAfter).toBeNull()
  })
})
