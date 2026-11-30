import { parseFragment } from 'parse5'
import { describe, expect, it } from 'vitest'

import { isOwnImagePath, markdownExcerpt, renderMarkdown } from '../../app/utils/markdown'

// An image URL as POST /api/v1/article_images returns it (a real one from Rails).
const OWN_IMAGE =
  '/rails/active_storage/representations/proxy/eyJfcmFpbHMiOnsiZGF0YSI6NywicHVyIjoiYmxvYl9pZCJ9fQ==--7942e30c61b2a474e26c87d34c5b8669dedfae29/eyJfcmFpbHMiOnsiZGF0YSI6eyJmb3JtYXQiOiJqcGciLCJyZXNpemVfdG9fbGltaXQiOlsxNjAwLDE2MDBdfSwicHVyIjoidmFyaWF0aW9uIn19--ffbabb963f85ba0fb5681abddd1d321e82c91454/image.jpg'

// ---------------------------------------------------------------------------
// The output is checked with parse5, a spec-compliant HTML parser (the same
// parsing rules as the browser), independently of sanitize-html's own parser.
// So these tests see the DOM the browser would build from the HTML.

interface Element {
  tag: string
  attrs: Record<string, string>
  text: string
}

interface P5Node {
  nodeName: string
  tagName?: string
  attrs?: { name: string; value: string }[]
  childNodes?: P5Node[]
  value?: string
}

const ALLOWED_ATTRIBUTES: Record<string, string[]> = {
  a: ['href', 'title', 'target', 'rel'],
  img: ['src', 'alt', 'title', 'loading'],
  ol: ['start'],
  code: ['class'],
  span: ['class'],
  th: ['class'],
  td: ['class'],
}
const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 's', 'code', 'pre',
  'blockquote', 'ul', 'ol', 'li', 'a', 'img', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
])

function textOf(node: P5Node): string {
  if (node.nodeName === '#text') return node.value ?? ''
  return (node.childNodes ?? []).map(textOf).join('')
}

function elements(html: string): Element[] {
  const result: Element[] = []
  const walk = (node: P5Node) => {
    if (node.tagName) {
      result.push({
        tag: node.tagName,
        attrs: Object.fromEntries((node.attrs ?? []).map((a) => [a.name, a.value])),
        text: textOf(node),
      })
    }
    for (const child of node.childNodes ?? []) walk(child)
  }
  walk(parseFragment(html) as unknown as P5Node)
  return result
}

function protocolOf(url: string): string | null {
  try {
    return new URL(url).protocol
  } catch {
    return null
  }
}

// Renders and asserts that the result is safe, whatever the input:
// allowlisted tags and attributes only, no event handlers or styles, links
// http(s)/mailto opening in a new tab with rel, images only from this site's
// own Active Storage paths.
function render(source: string): { html: string; els: Element[] } {
  const html = renderMarkdown(source)
  const els = elements(html)
  for (const el of els) {
    expect(ALLOWED_TAGS.has(el.tag), `unexpected <${el.tag}> in ${html}`).toBe(true)
    for (const name of Object.keys(el.attrs)) {
      expect(ALLOWED_ATTRIBUTES[el.tag] ?? [], `unexpected ${name} on <${el.tag}> in ${html}`).toContain(name)
    }
    if (el.tag === 'a') {
      expect(['http:', 'https:', 'mailto:']).toContain(protocolOf(el.attrs.href ?? ''))
      expect(el.attrs.target).toBe('_blank')
      expect(el.attrs.rel).toBe('noopener noreferrer nofollow')
    }
    if (el.tag === 'img') {
      expect(el.attrs.src ?? '').toMatch(/^\/rails\/active_storage\/representations\/proxy\/[^/]+\/[^/]+\/[^/]+$/)
      expect(protocolOf(el.attrs.src ?? '')).toBeNull() // a path, never an absolute URL
    }
  }
  // Belt and braces, on the raw markup too: only inside real tags, because
  // escaped text may legitimately read "&lt;img onerror=...&gt;".
  // Attribute names are checked with the quoted values blanked out, because a
  // correctly escaped value may contain text such as "a&quot; onmouseover=".
  for (const tag of html.match(/<[^>]*>/g) ?? []) {
    const names = tag.replace(/"[^"]*"|'[^']*'/g, '""')
    expect(tag).not.toMatch(/^<\/?(script|iframe|svg|style|object|embed|form|math|base|meta|link)\b/i)
    expect(names).not.toMatch(/\son[a-z]+\s*=/i)
    expect(names).not.toMatch(/\sstyle\s*=/i)
    expect(tag).not.toMatch(/(href|src)\s*=\s*["']?\s*(javascript|vbscript|data|file):/i)
  }
  return { html, els }
}

const tags = (els: Element[], tag: string) => els.filter((el) => el.tag === tag)

// ---------------------------------------------------------------------------

describe('renderMarkdown: normal Markdown', () => {
  it('renders headings', () => {
    const { els } = render('# One\n\n## Two\n\n### Three')
    expect(els.map((el) => [el.tag, el.text])).toEqual([['h1', 'One'], ['h2', 'Two'], ['h3', 'Three']])
  })

  it('renders bold, italic and strikethrough', () => {
    const { els } = render('**bold** *italic* _also_ ~~gone~~')
    expect(tags(els, 'strong')[0]?.text).toBe('bold')
    expect(tags(els, 'em').map((el) => el.text)).toEqual(['italic', 'also'])
    expect(tags(els, 's')[0]?.text).toBe('gone')
  })

  it('renders bulleted and numbered lists, keeping the start number', () => {
    // "3)" uses another delimiter than "1.", so it starts a second list.
    const { els } = render('- a\n- b\n\n1. one\n2. two\n\n3) three\n4) four')
    expect(tags(els, 'ul')).toHaveLength(1)
    expect(tags(els, 'li').map((el) => el.text)).toEqual(['a', 'b', 'one', 'two', 'three', 'four'])
    expect(tags(els, 'ol').map((el) => el.attrs.start)).toEqual([undefined, '3'])
  })

  it('renders inline code, escaping its content', () => {
    const { html, els } = render('Use `<b>x</b> & y` here')
    expect(tags(els, 'code')[0]?.text).toBe('<b>x</b> & y')
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt; &amp; y')
  })

  it.each([
    ['ruby', 'def hello; end', 'def'],
    ['rb', 'def hello; end', 'def'],
    ['javascript', 'const a = 1', 'const'],
    ['js', 'const a = 1', 'const'],
    ['typescript', 'interface A { b: string }', 'interface'],
    ['ts', 'interface A { b: string }', 'interface'],
    ['bash', 'if [ -f x ]; then echo hi; fi', 'if'],
    ['sh', 'if [ -f x ]; then echo hi; fi', 'if'],
    ['json', '{ "a": true }', 'true'],
    ['sql', 'SELECT * FROM articles', 'SELECT'],
    ['html', '<div class="a">x</div>', 'div'],
    ['xml', '<note><to>x</to></note>', 'note'],
    ['css', 'a { color: red; }', 'color'],
  ])('highlights a %s code block', (language, code, token) => {
    const { els } = render(`\`\`\`${language}\n${code}\n\`\`\``)
    expect(tags(els, 'pre')).toHaveLength(1)
    expect(tags(els, 'code')[0]?.attrs.class).toBe(`language-${language}`)
    const spans = tags(els, 'span')
    expect(spans.length).toBeGreaterThan(0)
    expect(spans.every((el) => /^hljs-/.test(el.attrs.class ?? ''))).toBe(true)
    expect(spans.map((el) => el.text).join(' ')).toContain(token)
    // The code itself is unchanged, only wrapped in spans.
    expect(tags(els, 'code')[0]?.text).toBe(`${code}\n`)
  })

  it('shows code in other languages as plain escaped text', () => {
    const { els } = render('```python\nprint("<b>")\n```')
    expect(tags(els, 'span')).toHaveLength(0)
    expect(tags(els, 'code')[0]?.text).toBe('print("<b>")\n')
  })

  it('shows code without a language as plain escaped text', () => {
    const { els } = render('```\n<script>alert(1)</script>\n```')
    expect(tags(els, 'code')[0]?.text).toBe('<script>alert(1)</script>\n')
  })

  it('renders links that open in a new tab with rel', () => {
    const { els } = render('[Rails](https://rubyonrails.org "The site") and [mail](mailto:a@example.com)')
    const links = tags(els, 'a')
    expect(links.map((a) => [a.text, a.attrs.href, a.attrs.title])).toEqual([
      ['Rails', 'https://rubyonrails.org', 'The site'],
      ['mail', 'mailto:a@example.com', undefined],
    ])
  })

  it('links bare URLs, autolinks and email addresses', () => {
    const { els } = render('See https://example.com/a?b=1 or <http://example.org> or write to me@example.com')
    expect(tags(els, 'a').map((a) => a.attrs.href)).toEqual([
      'https://example.com/a?b=1',
      'http://example.org',
      'mailto:me@example.com',
    ])
  })

  it('renders reference-style links', () => {
    const { els } = render('[docs][1]\n\n[1]: https://example.com/docs')
    expect(tags(els, 'a')[0]?.attrs.href).toBe('https://example.com/docs')
  })

  it('renders images uploaded to this site, lazily loaded', () => {
    const { els } = render(`![A cat](${OWN_IMAGE} "Cute")`)
    expect(tags(els, 'img')[0]?.attrs).toEqual({
      src: OWN_IMAGE,
      alt: 'A cat',
      title: 'Cute',
      loading: 'lazy',
    })
  })

  it('renders own images in reference style and inside links', () => {
    const { els } = render(`![ref][pic] and [![linked](${OWN_IMAGE})](https://example.com)\n\n[pic]: ${OWN_IMAGE}`)
    expect(tags(els, 'img').map((img) => img.attrs.alt)).toEqual(['ref', 'linked'])
    expect(tags(els, 'a').map((a) => a.attrs.href)).toEqual(['https://example.com'])
  })

  it('shows an external image as its alt text, without loading it', () => {
    const { html, els } = render('Look: ![A **cat** <b>](https://example.com/cat.png "Cute")')
    expect(tags(els, 'img')).toHaveLength(0)
    expect(tags(els, 'p')[0]?.text).toBe('Look: A cat <b>')
    expect(html).not.toContain('example.com')
  })

  it('shows the upload placeholder as text', () => {
    const { els } = render('![Uploading…]()')
    expect(tags(els, 'img')).toHaveLength(0)
    expect(tags(els, 'p')[0]?.text).toBe('Uploading…')
  })

  it('renders tables, with alignment as classes instead of style', () => {
    const { els } = render('| Left | Middle | Right |\n|:-----|:------:|------:|\n| a | b | c |')
    expect(tags(els, 'table')).toHaveLength(1)
    expect(tags(els, 'th').map((el) => [el.text, el.attrs.class])).toEqual([
      ['Left', 'md-align-left'],
      ['Middle', 'md-align-center'],
      ['Right', 'md-align-right'],
    ])
    expect(tags(els, 'td').map((el) => el.text)).toEqual(['a', 'b', 'c'])
  })

  it('turns single newlines into line breaks (old plain-text articles)', () => {
    const { els } = render('line one\nline two\n\nnew paragraph')
    expect(tags(els, 'br')).toHaveLength(1)
    expect(tags(els, 'p')).toHaveLength(2)
  })

  it('renders blockquotes and horizontal rules', () => {
    const { els } = render('> quoted\n\n---\n\nafter')
    expect(tags(els, 'blockquote')[0]?.text.trim()).toBe('quoted')
    expect(tags(els, 'hr')).toHaveLength(1)
  })

  it('returns an empty string for empty input', () => {
    expect(renderMarkdown('')).toBe('')
    expect(renderMarkdown(null)).toBe('')
    expect(renderMarkdown(undefined)).toBe('')
  })
})

describe('renderMarkdown: raw HTML is escaped, never rendered', () => {
  it.each([
    '<script>alert(1)</script>',
    '<SCRIPT SRC=//evil.example/x.js></SCRIPT>',
    '<img src=x onerror=alert(1)>',
    '<iframe src="https://evil.example"></iframe>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '<svg onload=alert(1)><circle r=1 /></svg>',
    '<svg><script>alert(1)</script></svg>',
    '<style>body { display: none }</style>',
    '<div style="background:url(javascript:alert(1))">x</div>',
    '<form action="https://evil.example"><input name=password><button>Go</button></form>',
    '<object data="x.swf"></object><embed src="x.swf">',
    '<base href="https://evil.example/">',
    '<meta http-equiv="refresh" content="0;url=https://evil.example">',
    '<link rel=stylesheet href="https://evil.example/x.css">',
    '<a href="javascript:alert(1)">click</a>',
    '<details open ontoggle=alert(1)>',
    '<body onload=alert(1)>',
    '<math><mi xlink:href="javascript:alert(1)">x</mi></math>',
    '<marquee onstart=alert(1)>x</marquee>',
  ])('escapes %s', (source) => {
    const { html, els } = render(source)
    // Only the paragraph, plus safe links that linkify finds in URLs of the
    // escaped text (render() has checked those).
    expect(els.map((el) => el.tag).filter((tag) => tag !== 'a')).toEqual(['p'])
    // The source is shown to the reader as text.
    expect(els[0]?.text).toBe(source)
    expect(html).toContain('&lt;')
  })

  it('escapes HTML inside other Markdown (lists, headings, tables)', () => {
    const { els } = render('# <img src=x onerror=alert(1)>\n\n- <script>alert(1)</script>\n\n| <b>x</b> |\n|---|\n| y |')
    expect(els.some((el) => el.tag === 'img' || el.tag === 'b')).toBe(false)
  })
})

describe('renderMarkdown: dangerous URLs never become links or images', () => {
  it.each([
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'java%0ascript:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    // Entity-encoded schemes (decoded by markdown-it, then rejected).
    '&#106;avascript:alert(1)',
    '&#x6A;avascript:alert(1)',
    '&#0000106;avascript:alert(1)',
    'javascript&#58;alert(1)',
    'javascript&colon;alert(1)',
    '&#x09;javascript:alert(1)',
    // Percent-encoded: not a scheme at all, so a relative URL, also rejected.
    '%6Aavascript:alert(1)',
    // Relative and protocol-relative URLs: only http, https and mailto count.
    '/articles/1',
    '#top',
    '//evil.example/x',
    'evil.example',
  ])('does not link %s', (url) => {
    const { els } = render(`[click](${url})`)
    expect(tags(els, 'a')).toHaveLength(0)
  })

  it.each([
    // External images: never loaded, whatever the host.
    'https://example.com/cat.png',
    'http://example.com/cat.png',
    'HTTPS://EXAMPLE.COM/cat.png',
    // Our path on another host, or written as an absolute URL.
    `https://evil.example${OWN_IMAGE}`,
    `//evil.example${OWN_IMAGE}`,
    `http://localhost:5173${OWN_IMAGE}`,
    'javascript:alert(1)',
    `javascript:${OWN_IMAGE}`,
    'JaVaScRiPt:alert(1)',
    'java\tscript:alert(1)',
    '&#106;avascript:alert(1)',
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/svg+xml,<svg onload=alert(1)>',
    `data:image/png;base64,${OWN_IMAGE}`,
    'blob:https://example.com/1234',
    'mailto:a@example.com',
    'file:///etc/passwd',
    '/uploads/cat.png',
    '//evil.example/cat.png',
    '',
  ])('does not show an image from %s', (url) => {
    const { html, els } = render(`![cat](${url})`)
    expect(tags(els, 'img')).toHaveLength(0)
    expect(html).not.toMatch(/<img/i)
  })

  it.each([
    // Other Active Storage routes (originals, redirects) and lookalikes.
    '/rails/active_storage/blobs/redirect/abc/cat.png',
    '/rails/active_storage/blobs/proxy/abc/cat.png',
    '/rails/active_storage/representations/redirect/a/b/cat.png',
    '/rails/active_storage/representations/proxy/a/cat.png',
    '/rails/active_storage/representations/proxy/a/b/c/cat.png',
    '/rails/active_storage/representations/proxy//b/cat.png',
    '/RAILS/active_storage/representations/proxy/a/b/cat.png',
    '/api/v1/me',
    // Leaving the prefix with dot segments, encoded or not.
    '/rails/active_storage/representations/proxy/../../../../api/v1/me',
    '/rails/active_storage/representations/proxy/%2e%2e/%2e%2e/%2E%2E',
    '/rails/active_storage/representations/proxy/a/b/..',
    '/rails/active_storage/representations/proxy/a/./cat.png',
    // Backslashes, queries and fragments are rewritten or ignored by browsers.
    '/rails/active_storage/representations/proxy/a/b\\..\\..\\x.png',
    '/rails/active_storage/representations/proxy/a/b/cat.png?x=1',
    '/rails/active_storage/representations/proxy/a/b/cat.png#x',
  ])('does not show an image from the lookalike path %s', (url) => {
    expect(isOwnImagePath(url)).toBe(false)
    const { els } = render(`![cat](${url})`)
    expect(tags(els, 'img')).toHaveLength(0)
  })

  it('does not turn an own image path into a link (links must be absolute)', () => {
    const { els } = render(`[download](${OWN_IMAGE})`)
    expect(tags(els, 'a')).toHaveLength(0)
    expect(els.map((el) => el.text)).toContain('download')
  })

  it('does not link dangerous autolinks', () => {
    for (const source of ['<javascript:alert(1)>', '<vbscript:msgbox(1)>', '<data:text/html,x>']) {
      expect(tags(render(source).els, 'a')).toHaveLength(0)
    }
  })

  it('does not link dangerous reference definitions', () => {
    const { els } = render('[x][1] and ![y][2]\n\n[1]: javascript:alert(1)\n[2]: javascript:alert(2)')
    expect(tags(els, 'a')).toHaveLength(0)
    expect(tags(els, 'img')).toHaveLength(0)
  })
})

describe('renderMarkdown: images and raw <img> HTML', () => {
  it.each([
    `<img src="${OWN_IMAGE}" onerror="alert(1)">`,
    `<img src="${OWN_IMAGE}">`,
    `<img src=x onerror=alert(1)>`,
    `<IMG SRC="javascript:alert(1)">`,
    `<img src="data:image/svg+xml,<svg onload=alert(1)>">`,
    `<img src="https://evil.example/x.png">`,
    `<picture><source srcset="https://evil.example/x.png"><img src="${OWN_IMAGE}"></picture>`,
  ])('raw HTML %s stays text, even with an own path', (source) => {
    const { html, els } = render(source)
    expect(tags(els, 'img')).toHaveLength(0)
    expect(els.map((el) => el.tag).filter((tag) => tag !== 'a')).toEqual(['p'])
    expect(html).toContain('&lt;')
  })

  it('does not let an own image carry an onerror or other attribute', () => {
    for (const source of [
      `![x](${OWN_IMAGE} "t\\" onerror=\\"alert(1)")`,
      `![x](${OWN_IMAGE}" onerror="alert(1))`,
      `![x](<${OWN_IMAGE}" onerror="alert(1)>)`,
      `![x](${OWN_IMAGE}%22%20onerror=%22alert(1))`,
    ]) {
      const { els } = render(source)
      for (const img of tags(els, 'img')) {
        expect(Object.keys(img.attrs).every((name) => ['src', 'alt', 'title', 'loading'].includes(name))).toBe(true)
        expect(isOwnImagePath(img.attrs.src)).toBe(true)
      }
    }
  })

  it('keeps own images that the sanitizer sees again (re-rendered output)', () => {
    const once = renderMarkdown(`![x](${OWN_IMAGE})`)
    expect(tags(elements(once), 'img')).toHaveLength(1)
  })
})

describe('isOwnImagePath', () => {
  it('accepts the proxy paths the API returns', () => {
    expect(isOwnImagePath(OWN_IMAGE)).toBe(true)
    expect(isOwnImagePath('/rails/active_storage/representations/proxy/a%2Fb==/c+d/my%20photo.png')).toBe(true)
  })

  it('rejects empty values', () => {
    expect(isOwnImagePath('')).toBe(false)
    expect(isOwnImagePath(null)).toBe(false)
    expect(isOwnImagePath(undefined)).toBe(false)
  })
})

describe('renderMarkdown: no attribute breakouts', () => {
  it('keeps a quote in a link URL out of the attribute', () => {
    const { els } = render('[x](https://example.com" onmouseover="alert(1))')
    expect(tags(els, 'a').every((a) => Object.keys(a.attrs).sort().join() === 'href,rel,target')).toBe(true)
  })

  it('keeps a quote in a link title inside the title', () => {
    const { els } = render('[x](https://example.com "a\\" onmouseover=\\"alert(1)")')
    const link = tags(els, 'a')[0]
    expect(link?.attrs.title).toBe('a" onmouseover="alert(1)')
    expect(Object.keys(link?.attrs ?? {}).sort()).toEqual(['href', 'rel', 'target', 'title'])
  })

  it('keeps a quote in image alt text inside the alt', () => {
    const { els } = render(`![a" onerror="alert(1)](${OWN_IMAGE})`)
    const img = tags(els, 'img')[0]
    expect(img?.attrs.alt).toBe('a" onerror="alert(1)')
    expect(Object.keys(img?.attrs ?? {}).sort()).toEqual(['alt', 'loading', 'src'])
  })

  it('does not let a code fence info string add attributes', () => {
    const { els } = render('```js" onload="alert(1)\nx\n```')
    const code = tags(els, 'code')[0]
    expect(code).toBeDefined()
    expect(Object.keys(code?.attrs ?? {}).filter((name) => name !== 'class')).toEqual([])
    expect(code?.attrs.class ?? '').not.toMatch(/onload|"/)
  })

  it('does not let a code span or block close its element', () => {
    const { els } = render('`</code><script>alert(1)</script>`\n\n```\n</code></pre><img src=x onerror=alert(1)>\n```')
    expect(tags(els, 'code').map((el) => el.text)).toEqual([
      '</code><script>alert(1)</script>',
      '</code></pre><img src=x onerror=alert(1)>\n',
    ])
  })
})

describe('renderMarkdown: mutation XSS patterns stay text', () => {
  it.each([
    '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
    '<svg><style><img src=x onerror=alert(1)></style></svg>',
    '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
    '<form><math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>',
    '<!--><img src=x onerror=alert(1)>-->',
    '<![CDATA[><img src=x onerror=alert(1)>]]>',
    '<listing>&lt;img src=x onerror=alert(1)&gt;</listing>',
    '<a href="&#x26;#x6A;avascript:alert(1)">x</a>',
    '<textarea></textarea><img src=x onerror=alert(1)>',
    '<title><img src=x onerror=alert(1)></title>',
  ])('%s', (source) => {
    const { els } = render(source)
    expect(els.map((el) => el.tag)).toEqual(['p'])
  })

  it('stays safe when its own output is rendered again', () => {
    // Re-rendering escaped output must not "unescape" anything.
    const once = renderMarkdown('<img src=x onerror=alert(1)> [x](javascript:alert(1))')
    render(once)
  })
})

describe('renderMarkdown: every link opens safely in a new tab', () => {
  it('adds target and rel to inline, reference, autolinks and linkified links', () => {
    const { els } = render('[a](https://a.example) [b][1] <https://c.example> https://d.example e@f.example\n\n[1]: https://b.example')
    const links = tags(els, 'a')
    expect(links).toHaveLength(5)
    // render() checks target="_blank" and rel="noopener noreferrer nofollow" on each.
  })
})

describe('renderMarkdown: large input', () => {
  it('renders the API maximum (50,000 characters) of pathological input quickly', () => {
    for (const source of ['*'.repeat(50_000), '[a]('.repeat(12_500), '<'.repeat(50_000), '`'.repeat(50_000)]) {
      const started = performance.now()
      render(source)
      expect(performance.now() - started).toBeLessThan(3000)
    }
  })
})

describe('markdownExcerpt', () => {
  it('returns the text without Markdown syntax, code blocks or images', () => {
    const source = '# Title\n\nSome **bold** and `code` and [a link](https://x.example).\n\n```js\nhidden()\n```\n\n![alt](https://x.example/a.png) End'
    expect(markdownExcerpt(source)).toBe('Title Some bold and code and a link. End')
  })

  it('drops raw HTML tags', () => {
    expect(markdownExcerpt('Hello <script>alert(1)</script> <b>world</b>')).toBe('Hello alert(1) world')
  })

  it('cuts on a word boundary and adds an ellipsis', () => {
    const excerpt = markdownExcerpt('word '.repeat(100), 30)
    expect(excerpt.length).toBeLessThanOrEqual(30)
    expect(excerpt).toMatch(/^word( word)*…$/)
  })

  it('handles empty input', () => {
    expect(markdownExcerpt('')).toBe('')
    expect(markdownExcerpt(null)).toBe('')
  })
})
