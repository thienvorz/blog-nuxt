import { describe, expect, it } from 'vitest'

import { formatRelative, readingMinutes } from '../../app/utils/format'

const NOW = Date.parse('2026-11-27T12:00:00Z')

function ago(milliseconds: number): string {
  return new Date(NOW - milliseconds).toISOString()
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

describe('formatRelative', () => {
  it('says "just now" for less than a minute', () => {
    expect(formatRelative(ago(0), NOW)).toBe('just now')
    expect(formatRelative(ago(59_999), NOW)).toBe('just now')
  })

  it('treats a date in the future (clock skew) as just now', () => {
    expect(formatRelative(ago(-5 * MINUTE), NOW)).toBe('just now')
  })

  it('counts minutes, hours, days, months and years, rounding down', () => {
    expect(formatRelative(ago(MINUTE), NOW)).toBe('1 minute ago')
    expect(formatRelative(ago(59 * MINUTE + 59_000), NOW)).toBe('59 minutes ago')
    expect(formatRelative(ago(HOUR), NOW)).toBe('1 hour ago')
    expect(formatRelative(ago(2 * HOUR + 30 * MINUTE), NOW)).toBe('2 hours ago')
    expect(formatRelative(ago(DAY), NOW)).toBe('yesterday')
    expect(formatRelative(ago(3 * DAY), NOW)).toBe('3 days ago')
    expect(formatRelative(ago(29 * DAY), NOW)).toBe('29 days ago')
    expect(formatRelative(ago(30 * DAY), NOW)).toBe('last month')
    expect(formatRelative(ago(95 * DAY), NOW)).toBe('3 months ago')
    expect(formatRelative(ago(365 * DAY), NOW)).toBe('last year')
    expect(formatRelative(ago(3 * 365 * DAY), NOW)).toBe('3 years ago')
  })

  it('does not depend on the timezone of the date string', () => {
    expect(formatRelative('2026-11-27T13:00:00+03:00', NOW)).toBe('2 hours ago')
  })

  it('returns an invalid date unchanged', () => {
    expect(formatRelative('not a date', NOW)).toBe('not a date')
  })
})

describe('readingMinutes', () => {
  const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ')

  it('is at least one minute, also for an empty body', () => {
    expect(readingMinutes('')).toBe(1)
    expect(readingMinutes(null)).toBe(1)
    expect(readingMinutes('Hello')).toBe(1)
  })

  it('rounds up at 200 words a minute', () => {
    expect(readingMinutes(words(200))).toBe(1)
    expect(readingMinutes(words(201))).toBe(2)
    expect(readingMinutes(words(1000))).toBe(5)
  })

  it('ignores Markdown syntax and link or image targets', () => {
    expect(readingMinutes(`## Title\n\n- [link text](https://example.com/a/b/c "t") ![alt](https://x.io/i.png)\n> ${words(199)}`)).toBe(2)
    expect(readingMinutes(`# ${'* - > | --- ``` '.repeat(300)}`)).toBe(1)
    const urls = Array.from({ length: 300 }, () => 'https://example.com/some/long/path').join(' ')
    expect(readingMinutes(urls)).toBe(1)
  })

  it('counts contractions and non-Latin words as one word each', () => {
    expect(readingMinutes(Array.from({ length: 200 }, () => "don't").join(' '))).toBe(1)
    expect(readingMinutes(Array.from({ length: 201 }, () => 'việt').join(' '))).toBe(2)
  })
})
