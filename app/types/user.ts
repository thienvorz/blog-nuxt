import type { PaginationMeta } from './api'
import type { ArticleListItem } from './article'

// Image URLs are relative paths (/rails/active_storage/...), used as they are
// in <img src>; server/middleware/rails-proxy.ts forwards them to Rails.

// UserSerializer.avatar: null when the user has no avatar.
// thumb: 128×128 (profiles), tiny: 40×40 (header, bylines).
export interface Avatar {
  thumb: string
  tiny: string
}

// UserSerializer.call: the signed-in user's own profile (session responses,
// GET/PATCH /me). The only shape that includes the email.
export interface User {
  id: number
  username: string
  email: string
  avatar: Avatar | null
  // When the email address was verified (ISO time), null = not verified yet.
  // New signups start unverified, and PATCH /me with a new email makes it
  // null again. Until then POST /articles and POST /articles/:id/comments
  // answer 403 errors.email_verification (utils/email-verification.ts).
  email_verified_at: string | null
  created_at: string
}

// UserSerializer.profile: someone's public profile (GET /users/:username). No email.
export interface PublicUser {
  id: number
  username: string
  avatar: Avatar | null
  created_at: string
}

// UserSerializer.author: embedded as an article's `author`.
export interface ArticleAuthor {
  id: number
  username: string
  avatar: Avatar | null
}

// Session response (RefreshTokenCookie#render_session) of POST /signup (201),
// POST /login, POST /auth/refresh and PATCH /me/password. The response also
// sets the httpOnly refresh-token cookie, which JavaScript never sees.
export interface SessionResponse {
  access_token: string
  expires_in: number // seconds (900)
  user: User
}

// POST /signup, sent as { "user": { ... } }.
// username: 3–30 characters, letters, digits and underscores (unique, ignoring case).
export interface SignupParams {
  username: string
  email: string
  password: string
  password_confirmation: string
}

// POST /login, sent at the top level: { "email": "...", "password": "..." }
export interface LoginParams {
  email: string
  password: string
}

// PATCH /me as multipart/form-data: user[username], user[email],
// user[avatar] (a file), user[remove_avatar]=true.
export interface ProfileParams {
  username: string
  email: string
  // A new image; null/undefined leaves the current one unchanged.
  avatar?: File | null
  // Removes the current avatar (a new file wins over it).
  remove_avatar?: boolean
}

// PATCH /me/password, sent at the top level (not wrapped in "user").
export interface PasswordParams {
  current_password: string
  password: string
  password_confirmation: string
}

// GET /users/:username: the profile and their public articles, paginated.
export interface UserProfileResponse {
  user: PublicUser
  articles: ArticleListItem[]
  meta: PaginationMeta
}
