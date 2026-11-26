// Link to a user's public profile (GET /users/:username on the API side).
// Usernames only contain letters, digits and underscores, but encoding keeps
// the URL safe for any name an old account might have.
export function profilePath(username: string): string {
  return `/users/${encodeURIComponent(username)}`
}
