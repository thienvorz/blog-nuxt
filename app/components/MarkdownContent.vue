<script setup lang="ts">
import 'highlight.js/styles/github.css'

// Renders a Markdown article body.
//
// This is the ONLY component in the app allowed to use v-html. It is safe
// here because the HTML comes exclusively from renderMarkdown()
// (app/utils/markdown.ts): markdown-it escapes all raw HTML, and the result
// is sanitized with a strict allowlist (no scripts, styles or event handlers;
// only http/https/mailto links and http/https images). The XSS tests are in
// tests/markdown/render-markdown.test.ts. renderMarkdown runs identically on
// the server and in the browser, so the hydrated HTML matches the SSR HTML.
//
// Never use v-html anywhere else; render user content as text or through
// this component.
const props = defineProps<{ source: string }>()

const html = computed(() => renderMarkdown(props.source))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- sanitized by renderMarkdown, see above -->
  <div class="markdown-body" v-html="html" />
</template>

<style>
/* Not scoped: the content comes from v-html. Everything is under
   .markdown-body. Colors and radii follow Ant Design's default tokens. */
.markdown-body {
  color: rgba(0, 0, 0, 0.88);
  font-size: 16px;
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
  margin: 0 0 1em;
}
.markdown-body h1,
.markdown-body h2,
.markdown-body h3,
.markdown-body h4,
.markdown-body h5,
.markdown-body h6 {
  margin: 1.6em 0 0.6em;
  font-weight: 600;
  line-height: 1.35;
  color: rgba(0, 0, 0, 0.88);
}
.markdown-body h1 {
  font-size: 30px;
}
.markdown-body h2 {
  font-size: 24px;
  padding-bottom: 0.25em;
  border-bottom: 1px solid #f0f0f0;
}
.markdown-body h3 {
  font-size: 20px;
}
.markdown-body h4 {
  font-size: 16px;
}
.markdown-body h5,
.markdown-body h6 {
  font-size: 14px;
}
.markdown-body a {
  color: #1677ff;
  text-decoration: none;
}
.markdown-body a:hover {
  color: #4096ff;
  text-decoration: underline;
}
.markdown-body ul,
.markdown-body ol {
  padding-left: 2em;
}
.markdown-body li + li {
  margin-top: 0.25em;
}
.markdown-body blockquote {
  padding: 0 1em;
  border-left: 4px solid #d9d9d9;
  color: rgba(0, 0, 0, 0.65);
}
.markdown-body hr {
  height: 1px;
  margin: 1.5em 0;
  border: 0;
  background: #f0f0f0;
}
.markdown-body img {
  max-width: 100%;
  height: auto;
  border-radius: 8px;
}
.markdown-body code {
  padding: 0.15em 0.4em;
  border: 1px solid rgba(5, 5, 5, 0.06);
  border-radius: 4px;
  background: rgba(150, 150, 150, 0.1);
  font-family: SFMono-Regular, Consolas, 'Liberation Mono', Menlo, Courier, monospace;
  font-size: 0.875em;
}
.markdown-body pre {
  padding: 16px;
  overflow: auto;
  border: 1px solid #f0f0f0;
  border-radius: 8px;
  background: #fafafa;
  line-height: 1.5;
}
.markdown-body pre code {
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 14px;
  overflow-wrap: normal;
  white-space: pre;
}
.markdown-body table {
  display: block;
  width: max-content;
  max-width: 100%;
  overflow: auto;
  border-collapse: collapse;
}
.markdown-body th,
.markdown-body td {
  padding: 8px 12px;
  border: 1px solid #f0f0f0;
}
.markdown-body th {
  background: #fafafa;
  font-weight: 600;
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
</style>
