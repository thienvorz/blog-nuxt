import { describe, expect, it } from 'vitest'

import type { Comment, CommentThread } from '../../app/types'
import {
  addComment,
  canDelete,
  canEdit,
  canReply,
  commentBy,
  countDelta,
  findComment,
  isGoneError,
  mentionOf,
  newestFirst,
  oldestFirst,
  replaceComment,
  toThreads,
  validateCommentBody,
  visibleCount,
} from '../../app/utils/comments'

const ALICE = { id: 1, username: 'alice', avatar_url: '/rails/active_storage/alice.png' }
const BOB = { id: 2, username: 'bob', avatar_url: null }

function comment(overrides: Partial<Comment>): Comment {
  return {
    id: 1,
    article_id: 8,
    parent_id: null,
    commenter: 'alice',
    author: ALICE,
    reply_to: null,
    body: 'Nice post',
    status: 'public',
    deleted: false,
    edited_at: null,
    created_at: '2026-11-20T10:00:00.000Z',
    updated_at: '2026-11-20T10:00:00.000Z',
    ...overrides,
  }
}

function thread(overrides: Partial<Comment>, replies: Comment[] = []): CommentThread {
  return { ...comment(overrides), replies }
}

const at = (day: number) => `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`

describe('newestFirst / oldestFirst', () => {
  const list = [
    comment({ id: 1, created_at: at(20) }),
    comment({ id: 2, created_at: at(21) }),
    comment({ id: 3, created_at: at(21) }),
  ]

  it('sorts by created_at, ids breaking ties', () => {
    expect(newestFirst(list).map((c) => c.id)).toEqual([3, 2, 1])
    expect(oldestFirst([...list].reverse()).map((c) => c.id)).toEqual([1, 2, 3])
  })

  it('does not change the original list', () => {
    newestFirst(list)
    oldestFirst(list)
    expect(list.map((c) => c.id)).toEqual([1, 2, 3])
  })
})

describe('toThreads', () => {
  // As the API sends them: top-level and replies oldest first.
  const api = [
    thread({ id: 1, created_at: at(20) }, [
      comment({ id: 3, parent_id: 1, created_at: at(21) }),
      comment({ id: 5, parent_id: 1, created_at: at(23), reply_to: { id: 2, username: 'bob' } }),
    ]),
    thread({ id: 2, created_at: at(22) }),
    thread({ id: 4, deleted: true, body: null, created_at: at(22) }, [comment({ id: 6, parent_id: 4, created_at: at(24) })]),
  ]

  it('puts top-level comments newest first and replies oldest first', () => {
    const threads = toThreads(api)
    expect(threads.map((t) => t.id)).toEqual([4, 2, 1])
    expect(threads[2]!.replies.map((r) => r.id)).toEqual([3, 5])
  })

  it('sorts replies oldest first even if they arrive in another order', () => {
    const shuffled = [thread({ id: 1 }, [comment({ id: 9, created_at: at(25) }), comment({ id: 3, created_at: at(21) })])]
    expect(toThreads(shuffled)[0]!.replies.map((r) => r.id)).toEqual([3, 9])
  })

  it('keeps placeholders with their replies and reply_to', () => {
    const threads = toThreads(api)
    expect(threads[0]).toMatchObject({ id: 4, deleted: true, body: null })
    expect(threads[0]!.replies.map((r) => r.id)).toEqual([6])
    expect(threads[2]!.replies[1]!.reply_to).toEqual({ id: 2, username: 'bob' })
  })

  it('does not change the input', () => {
    const before = JSON.stringify(api)
    toThreads(api)
    expect(JSON.stringify(api)).toBe(before)
  })

  it('handles no comments', () => expect(toThreads([])).toEqual([]))
})

describe('findComment', () => {
  const threads = [thread({ id: 1 }, [comment({ id: 3, parent_id: 1 })]), thread({ id: 2 })]
  it('finds top-level comments and replies', () => {
    expect(findComment(threads, 2)?.id).toBe(2)
    expect(findComment(threads, 3)?.id).toBe(3)
    expect(findComment(threads, 99)).toBeUndefined()
  })
})

describe('addComment', () => {
  const threads = [thread({ id: 1 }, [comment({ id: 3, parent_id: 1 })]), thread({ id: 2 })]

  it('adds a top-level comment as a new thread without replies', () => {
    const result = addComment(threads, comment({ id: 7 }))!
    expect(result.map((t) => t.id)).toEqual([1, 2, 7])
    expect(result[2]!.replies).toEqual([])
  })

  it('adds a reply at the end of its thread (also a reply to a reply)', () => {
    const reply = comment({ id: 8, parent_id: 1, reply_to: { id: 1, username: 'alice' } })
    const result = addComment(threads, reply)!
    expect(result[0]!.replies.map((r) => r.id)).toEqual([3, 8])
    expect(result[1]).toBe(threads[1])
  })

  it('returns null when the reply has no listed thread (deleted meanwhile)', () => {
    expect(addComment(threads, comment({ id: 8, parent_id: 42 }))).toBeNull()
  })

  it('replaces a comment that is already listed instead of adding it twice', () => {
    const result = addComment(threads, comment({ id: 3, parent_id: 1, body: 'again' }))!
    expect(result[0]!.replies).toHaveLength(1)
    expect(result[0]!.replies[0]!.body).toBe('again')
  })

  it('does not change the input', () => {
    addComment(threads, comment({ id: 8, parent_id: 1 }))
    expect(threads[0]!.replies).toHaveLength(1)
  })
})

describe('replaceComment', () => {
  const threads = [
    thread({ id: 1, body: 'old' }, [comment({ id: 3, parent_id: 1, body: 'old reply' })]),
    thread({ id: 2 }),
  ]

  it('replaces a top-level comment and keeps its replies (PATCH has none)', () => {
    const edited = comment({ id: 1, body: 'new', edited_at: at(25) })
    const result = replaceComment(threads, edited)!
    expect(result[0]).toMatchObject({ id: 1, body: 'new', edited_at: at(25) })
    expect(result[0]!.replies.map((r) => r.id)).toEqual([3])
    expect(result[1]).toBe(threads[1])
  })

  it('replaces a reply inside its thread', () => {
    const result = replaceComment(threads, comment({ id: 3, parent_id: 1, body: 'new reply' }))!
    expect(result[0]!.body).toBe('old')
    expect(result[0]!.replies[0]!.body).toBe('new reply')
  })

  it('returns null when the comment is not listed', () => {
    expect(replaceComment(threads, comment({ id: 99 }))).toBeNull()
  })
})

describe('visibleCount', () => {
  it('counts comments and replies, not placeholders', () => {
    const threads = [
      thread({ id: 1 }, [comment({ id: 3, parent_id: 1 }), comment({ id: 5, parent_id: 1 })]),
      thread({ id: 4, deleted: true, body: null }, [comment({ id: 6, parent_id: 4 })]),
      thread({ id: 2 }),
    ]
    expect(visibleCount(threads)).toBe(5)
    expect(visibleCount([])).toBe(0)
  })
})

describe('permissions', () => {
  const bobs = comment({ author: BOB, commenter: 'bob' })
  const alices = comment({ author: ALICE })
  const old = comment({ author: null, commenter: 'Old Timer' })
  const placeholder = comment({ author: BOB, deleted: true, body: null })

  describe('canEdit: the comment author only', () => {
    it('lets bob edit his own comment', () => expect(canEdit(bobs, BOB.id)).toBe(true))
    it("does not let alice (the article's author) edit bob's", () => expect(canEdit(bobs, ALICE.id)).toBe(false))
    it('lets alice edit her own', () => expect(canEdit(alices, ALICE.id)).toBe(true))
    it('not for guests or unknown auth', () => expect(canEdit(bobs, null)).toBe(false))
    it('not for a placeholder, even its author', () => expect(canEdit(placeholder, BOB.id)).toBe(false))
    it('not for old comments without an author', () => {
      expect(canEdit(old, BOB.id)).toBe(false)
      expect(canEdit(old, ALICE.id)).toBe(false)
    })
  })

  describe("canDelete: the comment's author or the article's author", () => {
    it('lets bob delete his own comment', () => expect(canDelete(bobs, BOB.id, false)).toBe(true))
    it("does not let bob delete alice's comment", () => expect(canDelete(alices, BOB.id, false)).toBe(false))
    it("lets alice, the article's author, delete bob's", () => expect(canDelete(bobs, ALICE.id, true)).toBe(true))
    it("lets the article's author delete old comments without an author", () => {
      expect(canDelete(old, ALICE.id, true)).toBe(true)
      expect(canDelete(old, BOB.id, false)).toBe(false)
    })
    it('not for guests', () => expect(canDelete(bobs, null, false)).toBe(false))
    it('not for a placeholder', () => {
      expect(canDelete(placeholder, BOB.id, false)).toBe(false)
      expect(canDelete(placeholder, ALICE.id, true)).toBe(false)
    })
  })

  describe('canReply', () => {
    it('any comment or reply, whoever is looking (guests go to the login page)', () => {
      expect(canReply(bobs)).toBe(true)
      expect(canReply(old)).toBe(true)
      expect(canReply(comment({ id: 3, parent_id: 1 }))).toBe(true)
    })
    it('not a placeholder (its replies still can be)', () => expect(canReply(placeholder)).toBe(false))
  })
})

describe('countDelta (comments_count: public, not placeholders, replies included)', () => {
  it('+1 for a new public comment or reply', () => {
    expect(countDelta('added', comment({}))).toBe(1)
    expect(countDelta('added', comment({ id: 3, parent_id: 1 }))).toBe(1)
  })

  it('0 for a new private or archived one (a reply to a private comment comes back private)', () => {
    expect(countDelta('added', comment({ status: 'private', parent_id: 1 }))).toBe(0)
    expect(countDelta('added', comment({ status: 'archived' }))).toBe(0)
  })

  it('-1 when a public, not deleted comment or reply is deleted (removed or left as a placeholder)', () => {
    expect(countDelta('deleted', comment({}))).toBe(-1)
    expect(countDelta('deleted', comment({ id: 3, parent_id: 1 }))).toBe(-1)
  })

  it('0 when a non-public comment is deleted', () => {
    expect(countDelta('deleted', comment({ status: 'private' }))).toBe(0)
  })

  it('0 when a placeholder is deleted again', () => {
    expect(countDelta('deleted', comment({ deleted: true, body: null }))).toBe(0)
  })
})

describe('mentionOf (the "@username" before a reply)', () => {
  it('shows whom a reply to a reply answered', () => {
    expect(mentionOf(comment({ author: BOB, reply_to: { id: 1, username: 'alice' } }))).toEqual({ id: 1, username: 'alice' })
  })

  it('nothing for a top-level comment or a direct reply', () => {
    expect(mentionOf(comment({ reply_to: null }))).toBeNull()
    expect(mentionOf(comment({ parent_id: 1, reply_to: null }))).toBeNull()
  })

  it('nothing when the author answered their own reply (Rails still sets reply_to)', () => {
    expect(mentionOf(comment({ author: BOB, reply_to: { id: 2, username: 'bob' } }))).toBeNull()
  })

  it('kept for an old comment without an author', () => {
    expect(mentionOf(comment({ author: null, reply_to: { id: 2, username: 'bob' } }))).toEqual({ id: 2, username: 'bob' })
  })
})

describe('isGoneError (message + refetch instead of a form error)', () => {
  const err = (status: number | null, errors: Record<string, string[]>) => ({ status, errors })

  it('404 errors.comment: gone, for every action', () => {
    for (const action of ['reply', 'edit', 'delete'] as const) {
      expect(isGoneError(err(404, { comment: ['not found'] }), action)).toBe(true)
    }
  })

  it('a 404 for the article is not about the comment', () => {
    expect(isGoneError(err(404, { article: ['not found'] }), 'reply')).toBe(false)
  })

  it('reply: 422 errors.parent "has been deleted" is gone; a body 422 is a form error', () => {
    expect(isGoneError(err(422, { parent: ['has been deleted'] }), 'reply')).toBe(true)
    expect(isGoneError(err(422, { body: ["can't be blank"] }), 'reply')).toBe(false)
  })

  it('edit: 422 errors.base (now a placeholder) is gone; a body 422 is a form error', () => {
    expect(isGoneError(err(422, { base: ["A deleted comment can't be edited"] }), 'edit')).toBe(true)
    expect(isGoneError(err(422, { body: ["can't be blank"] }), 'edit')).toBe(false)
    expect(isGoneError(err(422, { parent: ['has been deleted'] }), 'edit')).toBe(false)
  })

  it('403, 500 and network errors are not', () => {
    expect(isGoneError(err(403, { base: ['Only the comment author can edit it'] }), 'edit')).toBe(false)
    expect(isGoneError(err(500, {}), 'delete')).toBe(false)
    expect(isGoneError(err(null, {}), 'reply')).toBe(false)
  })
})

describe('commentBy', () => {
  it("uses the author's username and tiny avatar, not the free-text commenter", () => {
    expect(commentBy(comment({ commenter: 'Someone else' }))).toEqual({
      name: 'alice',
      avatarUrl: '/rails/active_storage/alice.png',
      username: 'alice',
    })
  })

  it('falls back to the commenter (no profile link, no avatar) for old comments', () => {
    expect(commentBy(comment({ author: null, commenter: 'Old Timer' }))).toEqual({
      name: 'Old Timer',
      avatarUrl: null,
      username: null,
    })
  })
})

describe('validateCommentBody (presence)', () => {
  it('accepts text', () => expect(validateCommentBody('Hi')).toBeNull())
  it.each(['', '  \n '])('rejects %j', (value) => expect(validateCommentBody(value)).toBe("can't be blank"))
})
