<script setup lang="ts">
import 'highlight.js/styles/github.css'

// Renders a Markdown article body.
//
// This is the ONLY component in the app allowed to use v-html. It is safe
// here because the HTML comes exclusively from renderMarkdown()
// (app/utils/markdown.ts): markdown-it escapes all raw HTML, and the result
// is sanitized with a strict allowlist (no scripts, styles or event handlers;
// only http/https/mailto links, and images only from this site's own
// /rails/active_storage/representations/proxy/ paths). The XSS tests are in
// tests/markdown/render-markdown.test.ts. renderMarkdown runs identically on
// the server and in the browser, so the hydrated HTML matches the SSR HTML.
//
// Never use v-html anywhere else; render user content as text or through
// this component.
const props = defineProps<{ source: string }>()

const html = computed(() => renderMarkdown(props.source))

// Colors and radii as CSS custom properties (see the styles below).
const themeVars = useThemeVars()
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- sanitized by renderMarkdown, see above -->
  <div class="markdown-body" :style="themeVars" v-html="html" />
</template>

<style>
/* Not scoped: the content comes from v-html. Everything is under
   .markdown-body. Colors and radii are the theme's tokens (useThemeVars).
   Wide content (code blocks, tables) scrolls inside itself, never the page. */
.markdown-body {
  min-width: 0;
  color: var(--token-color-text);
  font-size: 17px;
  line-height: 1.75;
  overflow-wrap: anywhere;
}
.markdown-body > :first-child {
  margin-top: 0;
}
.markdown-body > :last-child {
  margin-bottom: 0;
}
.markdown-body p,
.markdown-body ul,
.markdown-body ol,
.markdown-body blockquote,
.markdown-body pre,
.markdown-body table {
  margin: 0 0 1.25em;
}

/* Headings */
.markdown-body h1,
.markdown-body h2,
.markdown-body h3,
.markdown-body h4,
.markdown-body h5,
.markdown-body h6 {
  margin: 2em 0 0.6em;
  color: var(--token-color-text);
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.005em;
}
.markdown-body h1 {
  font-size: 1.75em;
}
.markdown-body h2 {
  font-size: 1.45em;
}
.markdown-body h3 {
  margin-top: 1.6em;
  font-size: 1.2em;
}
.markdown-body h4 {
  margin-top: 1.4em;
  font-size: 1em;
}
.markdown-body h5,
.markdown-body h6 {
  margin-top: 1.4em;
  color: var(--token-color-text-secondary);
  font-size: 0.875em;
}
/* A heading right after another one sits closer to it. */
.markdown-body :is(h1, h2, h3, h4, h5, h6) + :is(h1, h2, h3, h4, h5, h6) {
  margin-top: 0.8em;
}

/* Links */
.markdown-body a {
  color: var(--token-color-primary);
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 0.2em;
  transition: text-decoration-color var(--token-motion-duration) var(--token-motion-ease);
}
.markdown-body a:hover,
.markdown-body a:focus-visible {
  color: var(--token-color-primary-hover);
  text-decoration-color: currentColor;
}

/* Lists */
.markdown-body ul,
.markdown-body ol {
  padding-left: 1.6em;
}
.markdown-body li {
  padding-left: 0.2em;
}
.markdown-body li + li {
  margin-top: 0.35em;
}
.markdown-body li > ul,
.markdown-body li > ol {
  margin: 0.35em 0 0;
}
.markdown-body li > p {
  margin-bottom: 0.5em;
}
.markdown-body li::marker {
  color: var(--token-color-text-tertiary);
}

/* Blockquotes */
.markdown-body blockquote {
  padding: 0.1em 0 0.1em 1.1em;
  border-left: 3px solid var(--token-color-primary);
  color: var(--token-color-text-secondary);
  font-style: italic;
}
.markdown-body blockquote > :last-child {
  margin-bottom: 0;
}

.markdown-body hr {
  height: 1px;
  margin: 2.5em 0;
  border: 0;
  background: var(--token-color-border);
}

/* Images: on their own line, never wider than the column. */
.markdown-body img {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 1.5em auto;
  border-radius: var(--token-radius-lg);
}

/* Code */
.markdown-body code {
  padding: 0.15em 0.4em;
  border-radius: var(--token-radius-sm);
  background: var(--token-color-fill);
  font-family: SFMono-Regular, Consolas, 'Liberation Mono', Menlo, Courier, monospace;
  font-size: 0.85em;
}
.markdown-body pre {
  max-width: 100%;
  padding: 16px 20px;
  overflow-x: auto;
  border: 1px solid var(--token-color-border);
  border-radius: var(--token-radius-lg);
  background: var(--token-color-fill);
  line-height: 1.6;
  -webkit-overflow-scrolling: touch;
}
.markdown-body pre code {
  padding: 0;
  border-radius: 0;
  background: transparent;
  font-size: 14px;
  overflow-wrap: normal;
  white-space: pre;
}

/* Tables: scroll sideways inside themselves when too wide. */
.markdown-body table {
  display: block;
  width: max-content;
  max-width: 100%;
  overflow-x: auto;
  border-collapse: collapse;
  font-size: 0.9em;
  line-height: 1.5;
}
.markdown-body th,
.markdown-body td {
  padding: 8px 14px;
  border: 1px solid var(--token-color-border);
  overflow-wrap: normal;
}
.markdown-body th {
  background: var(--token-color-fill);
  font-weight: 600;
}
.markdown-body tbody tr:nth-child(even) {
  background: color-mix(in srgb, var(--token-color-fill) 50%, transparent);
}
.markdown-body .md-align-left {
  text-align: left;
}
.markdown-body .md-align-center {
  text-align: center;
}
.markdown-body .md-align-right {
  text-align: right;
}

@media (max-width: 767.98px) {
  .markdown-body {
    font-size: 16px;
  }
  .markdown-body pre {
    padding: 12px 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .markdown-body a {
    transition: none;
  }
}
</style>
