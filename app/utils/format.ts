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

// "2026-11-25T06:59:54.847Z" -> "Nov 25, 2026, 6:59 AM UTC" (utc) or the
// browser's local form, e.g. "Nov 25, 2026, 1:59 PM" (local).
export function formatDate(iso: string, mode: 'utc' | 'local' = 'local'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  if (mode === 'utc') return `${utcFormat.format(date)} UTC`
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
