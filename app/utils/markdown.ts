// Markdown rendering for article bodies. renderMarkdown() is the ONLY place
// that turns user content into HTML, and <MarkdownContent> is the only place
// that puts its result into the page (v-html). Never use v-html anywhere else.
//
// Two layers, both running identically on the server (Cloudflare Workers) and
// in the browser, so SSR and hydration produce the same HTML:
// 1. markdown-it with html: false: raw HTML in the source is escaped, not
//    rendered. Links must be http, https or mailto (validateLink), otherwise
//    they stay plain text.
// 2. sanitize-html on markdown-it's output, as a second line of defense with a
//    strict allowlist: only the tags and attributes markdown-it and
//    highlight.js produce, http/https/mailto links (http/https images), and
//    every link opens in a new tab with rel="noopener noreferrer nofollow".
//    sanitize-html is pure JavaScript (htmlparser2), unlike DOMPurify, which
//    needs a DOM (jsdom on the server, which does not run in Workers).
//
// Tests: tests/markdown/render-markdown.test.ts (rendering + XSS).

import MarkdownIt from 'markdown-it'
import sanitizeHtml from 'sanitize-html'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import ruby from 'highlight.js/lib/languages/ruby'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'

// Only these languages are bundled. Their aliases work too (js, ts, sh, rb,
// html, ...). Any other language is shown as plain, escaped code.
hljs.registerLanguage('bash', bash)
hljs.registerLanguage('css', css)
hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('json', json)
hljs.registerLanguage('ruby', ruby)
hljs.registerLanguage('sql', sql)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('xml', xml) // also html, xhtml, svg

const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])
const IMAGE_PROTOCOLS = new Set(['http:', 'https:'])

// True for an absolute URL with one of the allowed protocols. Relative and
// protocol-relative URLs (//host) are rejected. The URL parser is the same
// one the browser applies to href/src, so "java\tscript:" or "JAVASCRIPT:" are
// judged exactly as the browser would see them.
function hasAllowedProtocol(url: string | undefined, allowed: Set<string>): boolean {
  if (!url) return false
  try {
    return allowed.has(new URL(url).protocol)
  } catch {
    return false
  }
}

const md = new MarkdownIt({
  html: false, // raw HTML is escaped and shown as text
  linkify: true, // bare URLs and emails become links
  breaks: true, // a single newline is a line break (older plain-text articles)
  highlight(code, language) {
    if (!language || !hljs.getLanguage(language)) return '' // markdown-it escapes it
    try {
      return hljs.highlight(code, { language, ignoreIllegals: true }).value
    } catch {
      return ''
    }
  },
})

// Links (inline, reference, autolinks, linkify) and images: http, https,
// mailto only. A rejected URL leaves the Markdown as plain text.
md.validateLink = (url) => hasAllowedProtocol(url, LINK_PROTOCOLS)

// Table column alignment: markdown-it writes style="text-align:right". Turn
// it into a class, so the sanitizer can reject `style` everywhere.
md.core.ruler.push('table_align_class', (state) => {
  for (const token of state.tokens) {
    if (token.type !== 'th_open' && token.type !== 'td_open') continue
    const style = token.attrGet('style')
    if (style === null) continue
    token.attrs = (token.attrs ?? []).filter(([name]) => name !== 'style')
    const align = /^text-align:(left|center|right)$/.exec(String(style))?.[1]
    if (align) token.attrJoin('class', `md-align-${align}`)
  }
})

const ALIGN_CLASSES = ['md-align-left', 'md-align-center', 'md-align-right']

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'strong', 'em', 's', 'code', 'pre', 'blockquote',
    'ul', 'ol', 'li', 'a', 'img', 'span',
    'table', 'thead', 'tbody', 'tr', 'th', 'td',
  ],
  // `class` is deliberately not listed: classes are limited by allowedClasses.
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'loading'],
    ol: ['start'],
  },
  allowedClasses: {
    code: [/^language-[\w+#-]+$/],
    // highlight.js: "hljs-keyword", and sub-scopes such as "function_".
    span: [/^hljs-[\w-]+$/, /^[a-z]+_+$/],
    th: ALIGN_CLASSES,
    td: ALIGN_CLASSES,
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https'] },
  allowedSchemesAppliedToAttributes: ['href', 'src'],
  allowProtocolRelative: false,
  // Anything unexpected is shown as text rather than silently dropped.
  disallowedTagsMode: 'escape',
  parseStyleAttributes: false,
  transformTags: {
    // Every link opens in a new tab, without access to this page (noopener),
    // without a Referer (noreferrer), and without passing ranking (nofollow).
    // A link whose URL is not allowed becomes plain text.
    a: (_tagName, attribs) => {
      if (!hasAllowedProtocol(attribs.href, LINK_PROTOCOLS)) return { tagName: 'span', attribs: {} }
      return {
        tagName: 'a',
        attribs: {
          href: attribs.href!,
          ...(attribs.title ? { title: attribs.title } : {}),
          target: '_blank',
          rel: 'noopener noreferrer nofollow',
        },
      }
    },
    img: (_tagName, attribs) => ({ tagName: 'img', attribs: { ...attribs, loading: 'lazy' } }),
  },
  // Images must be http(s); anything else (mailto:, data:, relative) is dropped.
  exclusiveFilter: (frame) => frame.tag === 'img' && !hasAllowedProtocol(frame.attribs.src, IMAGE_PROTOCOLS),
}

// Markdown source -> sanitized HTML. The only source of v-html in the app
// (through <MarkdownContent>).
export function renderMarkdown(source: string | null | undefined): string {
  return sanitizeHtml(md.render(source ?? ''), SANITIZE_OPTIONS)
}

// Plain text from Markdown, for <meta name="description">: the text of
// paragraphs, headings, lists and tables, without code blocks or images,
// whitespace collapsed, cut on a word boundary. Never HTML.
export function markdownExcerpt(source: string | null | undefined, maxLength = 160): string {
  const parts: string[] = []
  for (const token of md.parse(source ?? '', {})) {
    if (token.type !== 'inline' || !token.children) continue
    for (const child of token.children) {
      if (child.type === 'text' || child.type === 'code_inline') parts.push(child.content)
      else if (child.type === 'softbreak' || child.type === 'hardbreak') parts.push(' ')
    }
    parts.push(' ')
  }
  // Raw HTML is plain text with html: false; drop tag-looking parts anyway.
  const text = parts.join('').replace(/<\/?[a-z][^<>]*>/gi, ' ').replace(/\s+/g, ' ').trim()
  return truncateOnWord(text, maxLength)
}

function truncateOnWord(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  const cut = text.slice(0, maxLength - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}
