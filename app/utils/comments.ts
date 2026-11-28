import type { Comment, CommentReplyTo, CommentThread, ValidationErrors } from '~/types'

// The API lists comments oldest first (order(:created_at, :id)). Top-level
// comments are shown newest first, replies oldest first (a conversation reads
// downwards). Ids break ties between equal timestamps.
export function newestFirst<T extends Comment>(comments: readonly T[]): T[] {
  return [...comments].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id)
}

export function oldestFirst<T extends Comment>(comments: readonly T[]): T[] {
  return [...comments].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id)
}

// The threads as shown: top-level comments newest first, each thread's
// replies oldest first. The input (the API's order) is not changed.
export function toThreads(threads: readonly CommentThread[]): CommentThread[] {
  return newestFirst(threads).map((thread) => ({ ...thread, replies: oldestFirst(thread.replies) }))
}

// Every comment in the threads, top-level ones and replies.
function* allComments(threads: readonly CommentThread[]): Generator<Comment> {
  for (const thread of threads) {
    yield thread
    yield* thread.replies
  }
}

export function findComment(threads: readonly CommentThread[], id: number): Comment | undefined {
  for (const comment of allComments(threads)) if (comment.id === id) return comment
  return undefined
}

// Adds a POST response: a top-level comment as a new thread, a reply at the
// end of its thread (its parent_id is always the top-level comment, also for
// a reply to a reply). A comment already listed is replaced instead. Returns
// null when the reply's thread isn't listed (deleted meanwhile): refetch.
export function addComment(threads: readonly CommentThread[], comment: Comment): CommentThread[] | null {
  if (findComment(threads, comment.id)) return replaceComment(threads, comment)
  if (comment.parent_id === null) return [...threads, { ...comment, replies: [] }]
  if (!threads.some((thread) => thread.id === comment.parent_id)) return null
  return threads.map((thread) =>
    thread.id === comment.parent_id ? { ...thread, replies: [...thread.replies, comment] } : thread,
  )
}

// Puts a PATCH response in place. It has no `replies`, so a thread keeps its
// own. Returns null when the comment isn't listed: refetch.
export function replaceComment(threads: readonly CommentThread[], comment: Comment): CommentThread[] | null {
  if (!findComment(threads, comment.id)) return null
  return threads.map((thread) => {
    if (thread.id === comment.id) return { ...thread, ...comment, replies: thread.replies }
    if (!thread.replies.some((reply) => reply.id === comment.id)) return thread
    return { ...thread, replies: thread.replies.map((reply) => (reply.id === comment.id ? comment : reply)) }
  })
}

// The "Comments (N)" heading: every comment shown with its text, replies
// included, placeholders not. For the article's author this includes
// non-public comments, so it can differ from the article's comments_count.
export function visibleCount(threads: readonly CommentThread[]): number {
  let count = 0
  for (const comment of allComments(threads)) if (!comment.deleted) count++
  return count
}

// Permissions, as Rails checks them (CommentsController). userId is the
// signed-in user's id, null for guests and while auth is unknown.
// - Edit: the comment's author only (not the article's author).
// - Delete: the comment's author or the article's author.
// - Placeholders have no actions: they can't be edited, replied to directly
//   (422) or usefully deleted again (nothing changes).
// Old comments without `author` have no user, so only the article's author
// can delete them and nobody can edit them.
export function isCommentAuthor(comment: Comment, userId: number | null): boolean {
  return userId !== null && comment.author !== null && comment.author.id === userId
}

export function canEdit(comment: Comment, userId: number | null): boolean {
  return !comment.deleted && isCommentAuthor(comment, userId)
}

export function canDelete(comment: Comment, userId: number | null, isArticleAuthor: boolean): boolean {
  return !comment.deleted && userId !== null && (isCommentAuthor(comment, userId) || isArticleAuthor)
}

// Shown to guests too (they go to the login page), so SSR = client.
export function canReply(comment: Comment): boolean {
  return !comment.deleted
}

// How the article's comments_count changes (Rails counts public comments,
// replies included, and not placeholders):
// - added: +1 for a public comment or reply (a reply to a private comment
//   comes back private: use the response's status);
// - deleted: -1 when the comment was public and not already a placeholder,
//   whether Rails removed it or kept it as a placeholder for its replies.
//   Deleting a placeholder again changes nothing.
export function countDelta(change: 'added' | 'deleted', comment: Comment): -1 | 0 | 1 {
  if (comment.status !== 'public' || comment.deleted) return 0
  return change === 'added' ? 1 : -1
}

// The "@username" shown before a reply's text, or null. Rails sets reply_to
// on every reply to a reply, also when the author answered their own reply:
// "@yourself" says nothing, so it is not shown (the data stays as it is).
export function mentionOf(comment: Comment): CommentReplyTo | null {
  const to = comment.reply_to
  if (!to || (comment.author !== null && comment.author.id === to.id)) return null
  return to
}

// A failed reply/edit/delete because the comment is gone or changed meanwhile
// (deleted by someone else, or hidden): the frontend shows a message and
// fetches the list again instead of showing the error in the form.
// - 404 errors.comment: the comment (or the answered one) no longer exists
//   or isn't visible. A 404 for the article itself is not this.
// - reply, 422 errors.parent ("has been deleted"): the answered comment is
//   now a placeholder.
// - edit, 422 errors.base ("A deleted comment can't be edited"): the comment
//   became a placeholder. A 422 on "body" is a form error, not this.
export function isGoneError(error: { status: number | null; errors: ValidationErrors }, action: 'reply' | 'edit' | 'delete'): boolean {
  if (error.status === 404) return 'comment' in error.errors
  if (error.status !== 422) return false
  if (action === 'reply') return 'parent' in error.errors
  if (action === 'edit') return 'base' in error.errors && !('body' in error.errors)
  return false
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
