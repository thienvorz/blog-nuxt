import { describe, expect, it } from 'vitest'

import { foldText, highlightSegments, matchRanges, searchTerms, snippetAround } from '../../app/utils/highlight'

// The marked parts only, in order.
function marked(text: string, query: string): string[] {
  return highlightSegments(text, query)
    .filter((segment) => segment.match)
    .map((segment) => segment.text)
}

// Segments joined back together, with [brackets] around the matches.
function render(text: string, query: string): string {
  return highlightSegments(text, query)
    .map((segment) => (segment.match ? `[${segment.text}]` : segment.text))
    .join('')
}

describe('foldText', () => {
  it('removes accents and case, including đ', () => {
    expect(foldText('Học Rails căn bản')).toBe('hoc rails can ban')
    expect(foldText('ĐÀ NẴNG')).toBe('da nang')
    expect(foldText('Đà Nẵng')).toBe('da nang')
  })
})

describe('searchTerms', () => {
  it('folds, splits on whitespace and on the characters Rails ignores, without duplicates', () => {
    expect(searchTerms('  Học   RAILS  ')).toEqual(['hoc', 'rails'])
    expect(searchTerms('"học rails"!')).toEqual(['hoc', 'rails'])
    expect(searchTerms('(a|b)&c:*')).toEqual(['a', 'b', 'c'])
    expect(searchTerms('rails Rails RAILS')).toEqual(['rails'])
    expect(searchTerms('!!!')).toEqual([])
  })
})

describe('highlightSegments', () => {
  it('matches without accents and case, and keeps the original text', () => {
    expect(render('Học Rails căn bản', 'hoc')).toBe('[Học] Rails căn bản')
    expect(render('Bài viết về Đà Nẵng', 'da nang')).toBe('Bài viết về [Đà] [Nẵng]')
  })

  it('also matches accented queries against unaccented text', () => {
    expect(render('hoc rails', 'HỌC')).toBe('[hoc] rails')
    expect(render('Da Nang', 'Đà Nẵng')).toBe('[Da] [Nang]')
  })

  it('handles text whose accents are separate combining marks (NFD)', () => {
    const decomposed = 'Học Rails'.normalize('NFD')
    const segments = highlightSegments(decomposed, 'hoc')
    expect(segments[0]).toEqual({ text: 'Học'.normalize('NFD'), match: true })
    expect(segments.map((segment) => segment.text).join('')).toBe(decomposed)
  })

  it('matches word prefixes only, like the Rails search', () => {
    expect(render('Learning Rails', 'rai')).toBe('Learning [Rai]ls')
    expect(render('Learning Rails', 'ails')).toBe('Learning Rails')
    expect(render('Brainstorm', 'rain')).toBe('Brainstorm')
  })

  it('treats regex characters in the query as plain text', () => {
    expect(render('Node.js and Nodexjs', 'node.js')).toBe('[Node.js] and Nodexjs')
    expect(render('C++ (and C#)', 'c++')).toBe('[C++] (and C#)')
    expect(render('a [b] c', '[b]')).toBe('a [[b]] c')
    expect(render('price $5 ^up', '$5 ^up')).toBe('price [$5] [^up]')
    expect(render('a\\b', 'a\\b')).toBe('[a\\b]')
    expect(() => highlightSegments('text', '(((')).not.toThrow()
    expect(() => highlightSegments('text', '[a-')).not.toThrow()
    // "*" is ignored like in Rails; the "." left over is a literal dot.
    expect(render('x.*y', '.*')).toBe('x[.]*y')
  })

  it('returns the text as one segment when nothing matches', () => {
    expect(highlightSegments('Học Rails', 'python')).toEqual([{ text: 'Học Rails', match: false }])
    expect(highlightSegments('Học Rails', '')).toEqual([{ text: 'Học Rails', match: false }])
    expect(highlightSegments('Học Rails', '!!!')).toEqual([{ text: 'Học Rails', match: false }])
    expect(highlightSegments('', 'rails')).toEqual([])
  })

  it('marks every occurrence of every word', () => {
    expect(render('Rails tips: rails, Ruby and RAILS', 'rails ruby')).toBe('[Rails] tips: [rails], [Ruby] and [RAILS]')
    expect(marked('Học Rails căn bản ở Đà Nẵng', 'nang hoc ban')).toEqual(['Học', 'bản', 'Nẵng'])
  })

  it('merges overlapping matches into one mark', () => {
    // "ra" and "rails" both start at "Rails".
    expect(render('Rails', 'ra rails')).toBe('[Rails]')
    expect(highlightSegments('Rails guide', 'rails ra')).toEqual([
      { text: 'Rails', match: true },
      { text: ' guide', match: false },
    ])
  })

  it('merges adjacent matches into one mark', () => {
    // "node." ends where "js" starts.
    expect(matchRanges('node.js', 'node. js')).toEqual([[0, 7]])
    expect(render('use node.js', 'node. js')).toBe('use [node.js]')
  })

  it('never loses or reorders text', () => {
    const text = 'Đà Nẵng — Học Rails (căn bản) & C++ / node.js'
    for (const query of ['da', 'hoc rails', 'c++', 'node.js', '(', 'zzz', 'n']) {
      expect(highlightSegments(text, query).map((segment) => segment.text).join('')).toBe(text)
    }
  })
})

describe('snippetAround', () => {
  const long = `${'Lorem ipsum dolor sit amet. '.repeat(5)}Học Rails ở Đà Nẵng. ${'Consectetur adipiscing elit. '.repeat(3)}`

  it('keeps short text as it is', () => {
    expect(snippetAround('Học Rails', 'rails', 120)).toBe('Học Rails')
  })

  it('shows the first match of a long text, with ellipses', () => {
    const snippet = snippetAround(long, 'da nang', 60)
    expect(snippet).toContain('Đà Nẵng')
    expect(snippet.startsWith('…')).toBe(true)
    expect(snippet.endsWith('…')).toBe(true)
    expect(snippet.length).toBeLessThanOrEqual(62)
  })

  it('starts at the beginning when the match is near it or missing', () => {
    expect(snippetAround(long, 'lorem', 60).startsWith('Lorem')).toBe(true)
    expect(snippetAround(long, 'python', 60).startsWith('Lorem')).toBe(true)
  })
})
