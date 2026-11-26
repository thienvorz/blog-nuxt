import type { Status } from './article'

// CommentSerializer.author. Note the different avatar shape from an article
// author: one 40×40 URL, null when the user has no avatar.
export interface CommentAuthor {
  id: number
  username: string
  avatar_url: string | null
}

// CommentSerializer.call. `commenter` is a free-text display name (defaults
// to the author's username); `author` is null for old comments from before
// comments were linked to users. `body` is plain text, not Markdown.
export interface Comment {
  id: number
  article_id: number
  commenter: string
  author: CommentAuthor | null
  body: string
  status: Status
  created_at: string
  updated_at: string
}

// POST /articles/:article_id/comments, sent as { "comment": { ... } }
export interface CommentParams {
  // Optional: Rails uses the signed-in user's username when it is blank.
  commenter?: string
  body: string
  status: Status
}

// GET /articles/:article_id/comments (not paginated)
export interface CommentsResponse {
  comments: Comment[]
}
