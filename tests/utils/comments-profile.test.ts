import { describe, expect, it } from 'vitest'

import type { Comment } from '../../app/types'
import { commentBy, newestFirst, validateCommentBody } from '../../app/utils/comments'
import { formatMonth } from '../../app/utils/format'
import { DEFAULT_PER_PAGE, MAX_PER_PAGE, lastPageRedirect, pageParams, pageQuery } from '../../app/utils/pagination'
import { profileFormData, profilePath } from '../../app/utils/profile'

function comment(overrides: Partial<Comment>): Comment {
  return {
    id: 1,
    article_id: 1,
    commenter: 'alice',
    author: { id: 7, username: 'alice', avatar_url: '/rails/active_storage/tiny.png' },
    body: 'Nice post',
    status: 'public',
    created_at: '2026-11-20T10:00:00.000Z',
    updated_at: '2026-11-20T10:00:00.000Z',
    ...overrides,
  }
}

describe('newestFirst', () => {
  it('sorts by created_at, newest first, ids breaking ties', () => {
    const list = [
      comment({ id: 1, created_at: '2026-11-20T10:00:00.000Z' }),
      comment({ id: 2, created_at: '2026-11-21T10:00:00.000Z' }),
      comment({ id: 3, created_at: '2026-11-21T10:00:00.000Z' }),
    ]
    expect(newestFirst(list).map((c) => c.id)).toEqual([3, 2, 1])
  })

  it('does not change the original list', () => {
    const list = [comment({ id: 1 }), comment({ id: 2, created_at: '2026-11-22T00:00:00.000Z' })]
    newestFirst(list)
    expect(list.map((c) => c.id)).toEqual([1, 2])
  })
})

describe('commentBy', () => {
  it("uses the author's username and tiny avatar, not the free-text commenter", () => {
    expect(commentBy(comment({ commenter: 'Someone else' }))).toEqual({
      name: 'alice',
      avatarUrl: '/rails/active_storage/tiny.png',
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

describe('pagination', () => {
  it('reads page and per_page, with defaults for anything invalid', () => {
    expect(pageParams({})).toEqual({ page: 1, perPage: DEFAULT_PER_PAGE })
    expect(pageParams({ page: '3', per_page: '20' })).toEqual({ page: 3, perPage: 20 })
    expect(pageParams({ page: '0', per_page: '-5' })).toEqual({ page: 1, perPage: DEFAULT_PER_PAGE })
    expect(pageParams({ page: '2.5', per_page: 'abc' })).toEqual({ page: 1, perPage: DEFAULT_PER_PAGE })
    expect(pageParams({ page: ['4', '5'] })).toEqual({ page: 4, perPage: DEFAULT_PER_PAGE })
  })

  it('caps per_page like the API', () => {
    expect(pageParams({ per_page: '500' }).perPage).toBe(MAX_PER_PAGE)
  })

  it('leaves defaults out of the query', () => {
    expect(pageQuery(1, DEFAULT_PER_PAGE)).toEqual({})
    expect(pageQuery(2, 20)).toEqual({ page: '2', per_page: '20' })
  })

  it('redirects past the last page only', () => {
    const meta = { total_count: 25, total_pages: 3 }
    expect(lastPageRedirect(meta, 3)).toBeNull()
    expect(lastPageRedirect(meta, 9)).toBe(3)
    expect(lastPageRedirect({ total_count: 0, total_pages: 0 }, 5)).toBeNull()
    expect(lastPageRedirect(undefined, 5)).toBeNull()
  })
})

describe('profilePath', () => {
  it('encodes the username', () => {
    expect(profilePath('alice_1')).toBe('/users/alice_1')
    expect(profilePath('a/b?c')).toBe('/users/a%2Fb%3Fc')
  })
})

describe('profileFormData', () => {
  const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'me.png', { type: 'image/png' })

  it('sends username and email under user[...]', () => {
    const data = profileFormData({ username: 'alice', email: 'a@example.com' })
    expect(data.get('user[username]')).toBe('alice')
    expect(data.get('user[email]')).toBe('a@example.com')
    expect(data.has('user[avatar]')).toBe(false)
    expect(data.has('user[remove_avatar]')).toBe(false)
  })

  it('sends a new avatar, which wins over remove_avatar', () => {
    const data = profileFormData({ username: 'alice', email: 'a@example.com', avatar: png, remove_avatar: true })
    expect((data.get('user[avatar]') as File).name).toBe('me.png')
    expect(data.has('user[remove_avatar]')).toBe(false)
  })

  it('sends remove_avatar=true without a new file', () => {
    const data = profileFormData({ username: 'alice', email: 'a@example.com', remove_avatar: true })
    expect(data.get('user[remove_avatar]')).toBe('true')
    expect(data.has('user[avatar]')).toBe(false)
  })
})

describe('formatMonth', () => {
  it('formats the month in UTC (identical on server and client)', () => {
    expect(formatMonth('2026-11-25T06:59:54.847Z')).toBe('November 2026')
    expect(formatMonth('2026-11-30T23:59:59.000Z')).toBe('November 2026')
  })
  it('returns invalid input unchanged', () => expect(formatMonth('soon')).toBe('soon'))
})
