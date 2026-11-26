import type { Comment } from '~/types'

// The API lists comments oldest first (order(:created_at, :id)); they are
// shown newest first. Ids break ties between equal timestamps.
export function newestFirst(comments: readonly Comment[]): Comment[] {
  return [...comments].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id)
}

// Who wrote a comment. Comments of a user show that user's username (linking
// to the profile) and avatar. Old comments from before comments were linked
// to users only have the free-text `commenter`: no link, no avatar.
export interface CommentBy {
  name: string
  avatarUrl: string | null
  // Set when `name` is a username with a public profile.
  username: string | null
}

export function commentBy(comment: Comment): CommentBy {
  if (comment.author) {
    return { name: comment.author.username, avatarUrl: comment.author.avatar_url, username: comment.author.username }
  }
  return { name: comment.commenter, avatarUrl: null, username: null }
}

// validates :body, presence: true (Rails wording, without the field name)
export function validateCommentBody(value: string): string | null {
  return value.trim() ? null : "can't be blank"
}
