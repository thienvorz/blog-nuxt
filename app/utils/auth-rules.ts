// Client-side checks that mirror the Rails User model, so most mistakes show
// up before submitting. The API stays the authority: its 422 errors are shown
// next to the same fields (uniqueness can only be checked there).
// Each validator returns an error message (Rails wording, without the field
// name, which the form label already shows) or null when the value is fine.

// User::USERNAME_FORMAT, length 3..30
export const USERNAME_MIN = 3
export const USERNAME_MAX = 30
const USERNAME_FORMAT = /^[A-Za-z0-9_]+$/

// has_secure_password: min 8 (our validation), max 72 bytes (bcrypt).
export const PASSWORD_MIN = 8
export const PASSWORD_MAX_BYTES = 72

// Ruby's URI::MailTo::EMAIL_REGEXP.
const EMAIL_FORMAT =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/

// Rails normalizes username and email with strip (and downcases the email)
// before validating, so surrounding spaces are not an error.
export function validateUsername(value: string): string | null {
  const username = value.trim()
  if (!username) return "can't be blank"
  if (username.length < USERNAME_MIN) return `is too short (minimum is ${USERNAME_MIN} characters)`
  if (username.length > USERNAME_MAX) return `is too long (maximum is ${USERNAME_MAX} characters)`
  if (!USERNAME_FORMAT.test(username)) return 'may only contain letters, digits and underscores'
  return null
}

export function validateEmail(value: string): string | null {
  const email = value.trim()
  if (!email) return "can't be blank"
  if (!EMAIL_FORMAT.test(email)) return 'is invalid'
  return null
}

// For signup (and later the password change): the rules for a new password.
export function validateNewPassword(value: string): string | null {
  if (!value) return "can't be blank"
  if (value.length < PASSWORD_MIN) return `is too short (minimum is ${PASSWORD_MIN} characters)`
  if (new TextEncoder().encode(value).length > PASSWORD_MAX_BYTES) {
    return `is too long (maximum is ${PASSWORD_MAX_BYTES} bytes)`
  }
  return null
}

export function validateConfirmation(confirmation: string, password: string): string | null {
  if (!confirmation) return "can't be blank"
  if (confirmation !== password) return "doesn't match Password"
  return null
}
