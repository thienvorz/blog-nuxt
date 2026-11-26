import type { ProfileParams } from '~/types'

// Link to a user's public profile (GET /users/:username on the API side).
// Usernames only contain letters, digits and underscores, but encoding keeps
// the URL safe for any name an old account might have.
export function profilePath(username: string): string {
  return `/users/${encodeURIComponent(username)}`
}

// The multipart/form-data body for PATCH /me. Like articleFormData: the
// avatar is only sent when there is a new one; remove_avatar only without a
// new file, since a new file wins. Never set Content-Type yourself.
export function profileFormData(params: ProfileParams): FormData {
  const data = new FormData()
  data.append('user[username]', params.username)
  data.append('user[email]', params.email)
  if (params.avatar) {
    data.append('user[avatar]', params.avatar, params.avatar.name)
  } else if (params.remove_avatar) {
    data.append('user[remove_avatar]', 'true')
  }
  return data
}
