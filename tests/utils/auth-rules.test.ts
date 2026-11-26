import { describe, expect, it } from 'vitest'

import { validateConfirmation, validateEmail, validateNewPassword, validateUsername } from '../../app/utils/auth-rules'

describe('validateUsername (User: 3..30, [A-Za-z0-9_])', () => {
  it.each(['abc', 'alice_99', 'A'.repeat(30), '  bob  '])('accepts %j', (value) => {
    expect(validateUsername(value)).toBeNull()
  })

  it.each([
    ['', "can't be blank"],
    ['   ', "can't be blank"],
    ['ab', 'is too short (minimum is 3 characters)'],
    ['a'.repeat(31), 'is too long (maximum is 30 characters)'],
    ['al ice', 'may only contain letters, digits and underscores'],
    ['alice-b', 'may only contain letters, digits and underscores'],
    ['élise', 'may only contain letters, digits and underscores'],
  ])('rejects %j', (value, message) => {
    expect(validateUsername(value)).toBe(message)
  })
})

describe('validateEmail (URI::MailTo::EMAIL_REGEXP)', () => {
  it.each(['alice@example.com', ' Bob@Example.COM ', 'a.b+tag@sub.example.co', 'x@localhost'])('accepts %j', (value) => {
    expect(validateEmail(value)).toBeNull()
  })

  it.each(['alice', 'alice@', '@example.com', 'a b@example.com', 'alice@-example.com', 'alice@example..com'])(
    'rejects %j',
    (value) => {
      expect(validateEmail(value)).toBe('is invalid')
    },
  )

  it('requires a value', () => {
    expect(validateEmail('  ')).toBe("can't be blank")
  })
})

describe('validateNewPassword (min 8, max 72 bytes)', () => {
  it('accepts 8 characters and 72 bytes', () => {
    expect(validateNewPassword('password')).toBeNull()
    expect(validateNewPassword('a'.repeat(72))).toBeNull()
  })

  it('rejects blank, short and too long (in bytes)', () => {
    expect(validateNewPassword('')).toBe("can't be blank")
    expect(validateNewPassword('1234567')).toBe('is too short (minimum is 8 characters)')
    expect(validateNewPassword('a'.repeat(73))).toBe('is too long (maximum is 72 bytes)')
    // 25 × "é" is 25 characters but 50 bytes; 37 × "é" is 74 bytes.
    expect(validateNewPassword('é'.repeat(25))).toBeNull()
    expect(validateNewPassword('é'.repeat(37))).toBe('is too long (maximum is 72 bytes)')
  })
})

describe('validateConfirmation', () => {
  it('must match the password', () => {
    expect(validateConfirmation('password123', 'password123')).toBeNull()
    expect(validateConfirmation('password124', 'password123')).toBe("doesn't match Password")
    expect(validateConfirmation('', 'password123')).toBe("can't be blank")
  })
})
