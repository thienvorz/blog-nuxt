// Dates are formatted twice on purpose (see <LocalTime>): the server and the
// hydrating client use a fixed locale and UTC, so their HTML is identical;
// after mounting, the browser shows its own locale and timezone.
const utcFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })

const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

// "2026-11-25T06:59:54.847Z" -> "November 2026" (in UTC, so the server and
// the client agree; for "Joined …" on profiles, where the time doesn't matter).
export function formatMonth(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : monthFormat.format(date)
}

const relativeFormat = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

// "2 hours ago", "yesterday", "3 months ago": the time between `iso` and
// `now` (milliseconds since the epoch). Elapsed time only, with a fixed
// locale and no timezone, so the server and the hydrating client render the
// same text for the same `now` (see <RelativeTime>). A date in the future
// (clock skew) counts as "just now".
export function formatRelative(iso: string, now: number): string {
  const time = new Date(iso).getTime()
  if (Number.isNaN(time)) return iso
  const elapsed = Math.max(0, now - time)
  if (elapsed < MINUTE) return 'just now'
  if (elapsed < HOUR) return relativeFormat.format(-Math.floor(elapsed / MINUTE), 'minute')
  if (elapsed < DAY) return relativeFormat.format(-Math.floor(elapsed / HOUR), 'hour')
  if (elapsed < 30 * DAY) return relativeFormat.format(-Math.floor(elapsed / DAY), 'day')
  if (elapsed < 365 * DAY) return relativeFormat.format(-Math.floor(elapsed / (30 * DAY)), 'month')
  return relativeFormat.format(-Math.floor(elapsed / (365 * DAY)), 'year')
}

// "2026-11-25T06:59:54.847Z" -> "Nov 25, 2026, 6:59 AM UTC" (utc) or the
// browser's local form, e.g. "Nov 25, 2026, 1:59 PM" (local).
export function formatDate(iso: string, mode: 'utc' | 'local' = 'local'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  if (mode === 'utc') return `${utcFormat.format(date)} UTC`
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

const WORDS_PER_MINUTE = 200
// Link and image targets are not read: "[text](https://…)" keeps only "text".
const MARKDOWN_URLS = /\]\([^)\s]*(?:\s+"[^"]*")?\)|<https?:[^>\s]+>|https?:\/\/\S+/g
const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu

// "4 min read" for an article body (Markdown source), at 200 words a minute,
// at least 1. Code counts too: it takes time to read. Deterministic, so the
// server and the hydrating client agree.
export function readingMinutes(source: string | null | undefined): number {
  const words = (source ?? '').replace(MARKDOWN_URLS, ' ').match(WORD)?.length ?? 0
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE))
}
