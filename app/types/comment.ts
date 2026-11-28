import type { Status } from './article'

// CommentSerializer.author. Note the different avatar shape from an article
// author: one 40×40 URL, null when the user has no avatar.
export interface CommentAuthor {
  id: number
  username: string
  avatar_url: string | null
}

// CommentSerializer.reply_to: in a reply to a reply, the user it answered
// (for "@username"). null for a top-level comment, a direct reply to the
// top-level comment, or when that user has been deleted.
export interface CommentReplyTo {
  id: number
  username: string
}

// CommentSerializer.call: POST and PATCH responses, and each reply in a
// thread. `commenter` is a free-text display name (defaults to the author's
// username); `author` is null for old comments from before comments were
// linked to users. `body` is plain text, not Markdown.
export interface Comment {
  id: number
  article_id: number
  // null for a top-level comment; a reply's parent is always a top-level
  // comment (one level: a reply to a reply joins the same thread).
  parent_id: number | null
  commenter: string
  author: CommentAuthor | null
  reply_to: CommentReplyTo | null
  // null for a deleted placeholder (the text is erased, not hidden).
  body: string | null
  status: Status
  // A top-level comment deleted while it had replies stays as a placeholder.
  deleted: boolean
  // Set only when the author changed the text. Use it, never updated_at
  // (a soft delete moves that too), for the "edited" label.
  edited_at: string | null
  created_at: string
  updated_at: string
}

// CommentSerializer.thread: a top-level comment with its replies, oldest
// first. Only top-level comments in GET .../comments carry `replies`.
export interface CommentThread extends Comment {
  replies: Comment[]
}

// POST /articles/:article_id/comments, sent as { "comment": { ... } }
export interface CommentParams {
  // Optional: Rails uses the signed-in user's username when it is blank.
  commenter?: string
  body: string
  // A reply to a private comment takes that comment's status (Rails).
  status: Status
  // Makes it a reply. Replying to a reply: send that reply's id; Rails puts
  // the new comment in the same thread and sets reply_to.
  parent_id?: number
}

// PATCH /articles/:article_id/comments/:id, sent as { "comment": { body } }.
// By the comment's author only; nothing but the body changes.
export interface CommentEditParams {
  body: string
}

// GET /articles/:article_id/comments (not paginated): top-level comments,
// oldest first, each with its replies. A placeholder is listed only while it
// has replies the viewer can see.
export interface CommentsResponse {
  comments: CommentThread[]
}
