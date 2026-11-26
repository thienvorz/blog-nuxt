import { normalizeSearchQuery } from './search'

// Search highlighting without HTML: split plain text into segments and let the
// template render the matching ones in <mark> (HighlightText.vue). Nothing
// here produces markup, so titles and excerpts stay plain text.
//
// Matching follows the Rails search (see MIGRATION.md): accents and case don't
// matter ("hoc" matches "Học", "da nang" matches "Đà Nẵng"), and every query
// word matches as a word prefix ("rai" marks "Rails", "ails" marks nothing).
// The segments keep the original text with its accents.

export interface HighlightSegment {
  text: string
  match: boolean
}

const COMBINING_MARKS = /\p{M}/gu

// Lowercase without accents: "Học" → "hoc", "Đà Nẵng" → "da nang".
// (đ has no decomposition, so it is mapped by hand.)
export function foldText(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(COMBINING_MARKS, '').replace(/đ/g, 'd')
}

// Characters that Rails ignores in q (it is plain words, not a query
// language): quotes, & | ! : * and parentheses. They split words here too.
const QUERY_SEPARATORS = /[\s"'“”‘’&|!:*()]+/u

// The distinct folded words of a query.
export function searchTerms(query: string): string[] {
  const words = foldText(normalizeSearchQuery(query)).split(QUERY_SEPARATORS).filter(Boolean)
  return [...new Set(words)]
}

// The query is plain text: every regex character is literal.
export function escapeRegExp(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
}

// One base character with its combining marks ("ọ" written as o + U+0323),
// or stray marks at the very start.
const CHARACTER = /\P{M}\p{M}*|\p{M}+/gu
const STARTS_WITH_WORD_CHAR = /^[\p{L}\p{N}]/u

// The folded text, and for each of its code units the range of the original
// character it came from, so matches in the folded text map back.
function foldWithMap(text: string) {
  let folded = ''
  const starts: number[] = []
  const ends: number[] = []
  for (const match of text.matchAll(CHARACTER)) {
    const start = match.index
    const end = start + match[0].length
    const piece = foldText(match[0])
    folded += piece
    for (let i = 0; i < piece.length; i++) {
      starts.push(start)
      ends.push(end)
    }
  }
  return { folded, starts, ends }
}

// Where the query matches in the text: [start, end) ranges in the original
// text, sorted, with overlapping and touching matches merged.
export function matchRanges(text: string, query: string): Array<[number, number]> {
  const terms = searchTerms(query)
  if (!text || terms.length === 0) return []

  const { folded, starts, ends } = foldWithMap(text)
  const ranges: Array<[number, number]> = []
  for (const term of terms) {
    // A word prefix: not preceded by a letter or digit (only checked when the
    // term itself starts with one, so "+1" can still match after "c").
    const boundary = STARTS_WITH_WORD_CHAR.test(term) ? '(?<![\\p{L}\\p{N}])' : ''
    const pattern = new RegExp(boundary + escapeRegExp(term), 'gu')
    for (const match of folded.matchAll(pattern)) {
      ranges.push([starts[match.index]!, ends[match.index + match[0].length - 1]!])
    }
  }

  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged: Array<[number, number]> = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([range[0], range[1]])
  }
  return merged
}

// The text as segments: [{ text: 'Học', match: true }, { text: ' Rails', match: false }].
export function highlightSegments(text: string, query: string): HighlightSegment[] {
  if (!text) return []
  const segments: HighlightSegment[] = []
  let position = 0
  for (const [start, end] of matchRanges(text, query)) {
    if (start > position) segments.push({ text: text.slice(position, start), match: false })
    segments.push({ text: text.slice(start, end), match: true })
    position = end
  }
  if (position < text.length) segments.push({ text: text.slice(position), match: false })
  return segments
}

// A piece of at most about `length` characters of `text` that shows the
// first match (for the one-line excerpt in the header dropdown), cut at
// spaces where possible, with "…" where something was left out.
export function snippetAround(text: string, query: string, length = 120): string {
  if (text.length <= length) return text
  const first = matchRanges(text, query)[0]?.[0] ?? 0

  // Leave some context before the match.
  let start = Math.max(0, Math.min(first - Math.floor(length / 4), text.length - length))
  if (start > 0) {
    const space = text.indexOf(' ', start)
    if (space !== -1 && space < first) start = space + 1
  }
  let end = Math.min(text.length, start + length)
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end)
    if (space > first && space > start) end = space
  }

  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}
