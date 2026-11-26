import { describe, expect, it } from 'vitest'

import { parseSiteUrl } from '../../shared/utils/site-url'

describe('parseSiteUrl', () => {
  it('normalizes to an origin without a trailing slash', () => {
    expect(parseSiteUrl('https://blog.example.com/')).toBe('https://blog.example.com')
    expect(parseSiteUrl('  https://blog.example.com  ')).toBe('https://blog.example.com')
    expect(parseSiteUrl('http://localhost:5173')).toBe('http://localhost:5173')
  })

  it.each([undefined, null, '', '   ', 'blog.example.com', 'javascript:alert(1)', 'ftp://example.com'])(
    'rejects %s',
    (value) => {
      expect(parseSiteUrl(value)).toBeNull()
    },
  )
})
