import { WAKING_UP_MESSAGE } from '#shared/utils/api-unavailable'

import type { ValidationErrors } from '~/types'

// A normalized view of any failed request ($fetch FetchError, or the error of
// useFetch), so pages and forms don't dig through error objects.
export interface ApiError {
  // HTTP status, or null when no response arrived (network error).
  status: number | null
  // The Rails { errors: {...} } body, or {} if the body had another shape.
  errors: ValidationErrors
  // One human-readable summary, for alerts and notifications.
  message: string
  // Seconds from the Retry-After header (429 rate limits), or null.
  retryAfter: number | null
}

const DEFAULT_MESSAGES: { [status: number]: string } = {
  400: 'The request was invalid.',
  401: 'Please log in to continue.',
  403: 'You are not allowed to do that.',
  404: 'Not found.',
  422: 'Please fix the errors below.',
  429: 'Too many requests. Please try again later.',
  500: 'The server had a problem. Please try again later.',
  502: 'The API server is not reachable. Please try again later.',
  // Render (loading page, timeouts): the API is asleep or starting.
  503: WAKING_UP_MESSAGE,
  504: WAKING_UP_MESSAGE,
}

// "password_confirmation" -> "Password confirmation"
function humanize(field: string): string {
  const words = field.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

// Keys whose messages are whole sentences, shown as they are: "base", and
// the 403 "Verify your email address to create articles and comments".
const SENTENCE_KEYS = ['base', 'email_verification']

// Rails-style full messages: { title: ["can't be blank"] } -> ["Title can't be blank"].
// Sentence keys are shown as they are; { article: ["not found"] } reads
// "Article not found".
export function fullMessages(errors: ValidationErrors): string[] {
  const result: string[] = []
  for (const field of Object.keys(errors)) {
    for (const text of errors[field] ?? []) {
      result.push(SENTENCE_KEYS.includes(field) ? text : `${humanize(field)} ${text}`)
    }
  }
  return result
}

function isValidationErrors(value: unknown): value is ValidationErrors {
  return (
    !!value &&
    typeof value === 'object' &&
    Object.values(value).every((messages) => Array.isArray(messages) && messages.every((m) => typeof m === 'string'))
  )
}

// Splits Rails errors for a form: messages for the form's own fields go next
// to those fields ({ email: "Email has already been taken" }); everything else
// ("base", unknown keys) is shown above the form.
export interface FormErrors {
  fields: { [field: string]: string }
  form: string[]
}

export function formErrors(errors: ValidationErrors, fieldNames: readonly string[]): FormErrors {
  const result: FormErrors = { fields: {}, form: [] }
  for (const field of Object.keys(errors)) {
    const messages = fullMessages({ [field]: errors[field] ?? [] })
    if (messages.length === 0) continue
    if (field !== 'base' && fieldNames.includes(field)) result.fields[field] = messages.join('. ')
    else result.form.push(...messages)
  }
  return result
}

// Retry-After as seconds. Rails sends whole seconds (the rate limit's window,
// an upper bound); an HTTP date or anything else is ignored.
export function parseRetryAfter(value: string | null | undefined): number | null {
  if (typeof value !== 'string' || !/^\s*\d+\s*$/.test(value)) return null
  const seconds = Number(value.trim())
  return Number.isSafeInteger(seconds) ? seconds : null
}

// The message for a 429. Retry-After is the whole window, so the wait is at
// most that long: "up to".
export function rateLimitMessage(retryAfter: number | null): string {
  if (retryAfter === null) return DEFAULT_MESSAGES[429]!
  const minutes = Math.max(1, Math.ceil(retryAfter / 60))
  return `Too many requests. Please try again in up to ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
}

function headerOf(response: unknown, name: string): string | null {
  const headers = (response as { headers?: { get?: unknown } } | undefined)?.headers
  return headers && typeof headers.get === 'function' ? (headers.get(name) as string | null) : null
}

export function toApiError(error: unknown): ApiError {
  const e = (error && typeof error === 'object' ? error : {}) as {
    statusCode?: number
    status?: number
    response?: { status?: number; headers?: unknown }
    data?: unknown
  }
  const status = e.statusCode ?? e.response?.status ?? e.status ?? null

  if (!status) {
    return { status: null, errors: {}, message: 'Network error: could not reach the server.', retryAfter: null }
  }

  const body = e.data as { errors?: unknown } | undefined
  const errors = isValidationErrors(body?.errors) ? body.errors : {}
  const retryAfter = parseRetryAfter(headerOf(e.response, 'retry-after'))
  const messages = fullMessages(errors)
  // For 422 the details go next to the form fields, so keep the summary
  // generic. A 429 says how long to wait instead of Rails' "try again later".
  let message: string
  if (status === 429) message = rateLimitMessage(retryAfter)
  else if (status !== 422 && messages.length > 0) message = messages.join(' ')
  else message = DEFAULT_MESSAGES[status] ?? `Request failed (HTTP ${status}).`

  return { status, errors, message, retryAfter }
}
