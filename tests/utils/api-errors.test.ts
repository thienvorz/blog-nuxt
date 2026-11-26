import { describe, expect, it } from 'vitest'

import { formErrors, toApiError } from '../../app/utils/api-errors'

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
    })
  })
})
