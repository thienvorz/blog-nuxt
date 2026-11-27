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
}

const DEFAULT_MESSAGES: { [status: number]: string } = {
  400: 'The request was invalid.',
  401: 'Please log in to continue.',
  403: 'You are not allowed to do that.',
  404: 'Not found.',
  422: 'Please fix the errors below.',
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

// Rails-style full messages: { title: ["can't be blank"] } -> ["Title can't be blank"].
// "base" messages are shown as they are; { article: ["not found"] } reads
// "Article not found".
export function fullMessages(errors: ValidationErrors): string[] {
  const result: string[] = []
  for (const field of Object.keys(errors)) {
    for (const text of errors[field] ?? []) {
      result.push(field === 'base' ? text : `${humanize(field)} ${text}`)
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

export function toApiError(error: unknown): ApiError {
  const e = (error && typeof error === 'object' ? error : {}) as {
    statusCode?: number
    status?: number
    response?: { status?: number }
    data?: unknown
  }
  const status = e.statusCode ?? e.response?.status ?? e.status ?? null

  if (!status) {
    return { status: null, errors: {}, message: 'Network error: could not reach the server.' }
  }

  const body = e.data as { errors?: unknown } | undefined
  const errors = isValidationErrors(body?.errors) ? body.errors : {}
  const messages = fullMessages(errors)
  // For 422 the details go next to the form fields, so keep the summary generic.
  const message =
    status !== 422 && messages.length > 0
      ? messages.join(' ')
      : (DEFAULT_MESSAGES[status] ?? `Request failed (HTTP ${status}).`)

  return { status, errors, message }
}
