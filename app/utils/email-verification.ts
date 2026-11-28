import type { LocationQuery } from 'vue-router'

import type { ValidationErrors } from '~/types'

// Email verification and password reset: the rules the pages and forms share.

// The emailed links (Rails UserMailer) are /verify-email?token=... and
// /reset-password?token=.... The pages also accept #token=..., which the
// browser never sends to a server (Workers Logs record request URLs), so Rails
// can switch to it without a frontend change.
//
// The token is opaque: it is sent back exactly as received, decoded the way
// Rails encoded it (URI.encode_www_form, '+' = space):
// - `query` is the router's query, which the router already decoded that way;
// - `rawHash` is the hash as it was in the address (window.location.hash),
//   NOT route.hash: the router percent-decodes the hash, and decoding it
//   again would turn an encoded '+' (%2B) into a space.
// Only one non-empty string counts; ?token=a&token=b or an empty value is "no
// token". A `token` key in the query wins over the hash. The page then
// removes the token from the address (composables/useLinkToken.ts), so it
// doesn't stay in the address bar, the history or a Referer.
export interface LinkToken {
  token: string | null
  // The query without `token`.
  query: LocationQuery
}

function hashParams(rawHash: string): URLSearchParams {
  return new URLSearchParams(rawHash.replace(/^#/, ''))
}

export function takeLinkToken(query: LocationQuery, rawHash: string): LinkToken {
  const { token: queryValue, ...rest } = query
  let token = typeof queryValue === 'string' && queryValue !== '' ? queryValue : null

  if (token === null && !('token' in query)) {
    const values = hashParams(rawHash).getAll('token')
    if (values.length === 1 && values[0] !== '') token = values[0]!
  }

  return { token, query: rest }
}

// Whether the address holds a token anywhere (so the page must strip it).
export function hasLinkToken(query: LocationQuery, rawHash: string): boolean {
  return 'token' in query || hashParams(rawHash).has('token')
}

// Logged in with an email address that isn't verified yet: they can read,
// like, bookmark and edit, but creating articles and comments answers 403.
export function isUnverified(user: { email_verified_at: string | null } | null | undefined): boolean {
  return !!user && user.email_verified_at === null
}

interface ErrorLike {
  status: number | null
  errors: ValidationErrors
}

// POST /articles or /articles/:id/comments refused because the email isn't
// verified (the store's verified state was stale): 403 errors.email_verification.
export function isEmailVerificationError(error: ErrorLike): boolean {
  return error.status === 403 && 'email_verification' in error.errors
}

// POST /email/verify failed: 'invalid' when the token is bad, expired, used
// or for an older address (422 token; 400 when it was missing), 'error' for
// anything else (network, Rails asleep...), which the page offers to retry.
export function verifyOutcome(error: ErrorLike): 'invalid' | 'error' {
  return error.status === 422 || error.status === 400 ? 'invalid' : 'error'
}

// POST /password/reset failed: 'invalid-link' for a bad, expired or used
// token (422 token; 400 when missing), 'form' for everything else (422
// password / password_confirmation: the token still works; 429; network),
// shown in the form.
export function resetOutcome(error: ErrorLike): 'invalid-link' | 'form' {
  if (error.status === 400) return 'invalid-link'
  return error.status === 422 && 'token' in error.errors ? 'invalid-link' : 'form'
}
