<script setup lang="ts">
import {
  BoldOutlined,
  CodeOutlined,
  FontSizeOutlined,
  ItalicOutlined,
  LinkOutlined,
  OrderedListOutlined,
  QuestionCircleOutlined,
  SnippetsOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons-vue'
import type { Component } from 'vue'

import type { Edit, FormatAction } from '~/utils/markdown-editor'

// The article body editor (MIGRATION.md decision 7): a plain textarea, no
// editor library. Tabs "Write" / "Preview", plus "Side by side" on wide
// screens. The preview goes through <MarkdownContent>, the same rendering as
// the article page. Toolbar buttons and Ctrl+B / Ctrl+I / Ctrl+K wrap the
// selection or insert a template (utils/markdown-editor.ts).
//
// Use it inside an <a-form-item>: the <a-textarea> picks up the item's id
// and its blur validation.
//
// The `toolbar` slot adds buttons after the formatting ones (ArticleForm's
// "Insert image"). They drive the text through the exposed insertAtCursor()
// and replaceText().
//
// Rendered on the client only (the article form pages show a skeleton until
// the user is known), so the generated Tabs ids cannot mismatch on hydration.
const model = defineModel<string>({ required: true })
defineProps<{ placeholder?: string; disabled?: boolean }>()

type Mode = 'write' | 'preview' | 'split'
const mode = ref<Mode>('write')

// "Side by side" only where both panes fit.
const wide = ref(false)
let media: MediaQueryList | null = null
function onMediaChange() {
  wide.value = media?.matches ?? false
  if (!wide.value && mode.value === 'split') mode.value = 'write'
}
onMounted(() => {
  media = window.matchMedia('(min-width: 900px)')
  onMediaChange()
  media.addEventListener('change', onMediaChange)
})
onBeforeUnmount(() => media?.removeEventListener('change', onMediaChange))

// The preview follows the text with a short delay while typing side by side
// (rendering a long article on every keystroke would lag), immediately when
// the Preview tab is opened.
const previewSource = ref(model.value)
let previewTimer: ReturnType<typeof setTimeout> | undefined
watch(model, (value) => {
  clearTimeout(previewTimer)
  if (mode.value === 'split') previewTimer = setTimeout(() => (previewSource.value = value), 200)
})
watch(mode, () => {
  clearTimeout(previewTimer)
  previewSource.value = model.value
})
onBeforeUnmount(() => clearTimeout(previewTimer))

const length = computed(() => bodyLength(model.value))

interface Tool {
  action: FormatAction
  label: string
  icon: Component
  shortcut?: string
}
const TOOLS: Tool[] = [
  { action: 'bold', label: 'Bold', icon: BoldOutlined, shortcut: 'B' },
  { action: 'italic', label: 'Italic', icon: ItalicOutlined, shortcut: 'I' },
  { action: 'heading', label: 'Heading', icon: FontSizeOutlined },
  { action: 'link', label: 'Link', icon: LinkOutlined, shortcut: 'K' },
  { action: 'code', label: 'Inline code', icon: CodeOutlined },
  { action: 'codeBlock', label: 'Code block', icon: SnippetsOutlined },
  { action: 'bulletList', label: 'Bulleted list', icon: UnorderedListOutlined },
  { action: 'numberedList', label: 'Numbered list', icon: OrderedListOutlined },
]
const SHORTCUTS: { [key: string]: FormatAction } = { b: 'bold', i: 'italic', k: 'link' }

const isMac = ref(false)
onMounted(() => {
  isMac.value = /Mac|iPhone|iPad/.test(navigator.platform)
})
function toolTitle(tool: Tool) {
  return tool.shortcut ? `${tool.label} (${isMac.value ? '⌘' : 'Ctrl+'}${tool.shortcut})` : tool.label
}

const writePane = ref<HTMLElement | null>(null)
function textarea(): HTMLTextAreaElement | null {
  return writePane.value?.querySelector('textarea') ?? null
}

async function applyToTextarea(el: HTMLTextAreaElement, edit: Edit) {
  const expected = applyEdit(el.value, edit)

  el.focus()
  el.setSelectionRange(edit.from, edit.to)
  // insertText keeps the browser's undo history (Ctrl+Z undoes the
  // formatting). It is deprecated but supported by every current browser for
  // textareas; it fires an input event, which updates the model. Otherwise
  // set the value directly (no undo step). Only while the textarea really has
  // the focus: insertText types into whatever element is focused.
  let inserted = false
  if (document.activeElement === el) {
    try {
      inserted = document.execCommand('insertText', false, edit.insert)
    } catch {
      inserted = false
    }
  }
  if (!inserted || el.value !== expected) {
    model.value = expected
    await nextTick()
  }
  el.setSelectionRange(edit.selectionStart, edit.selectionEnd)
}

async function format(action: FormatAction) {
  const el = textarea()
  if (!el || el.disabled) return
  await applyToTextarea(el, formatEdit(el.value, el.selectionStart, el.selectionEnd, action))
}

// Inserts text at the cursor (replacing the selection), as one undo step.
async function insertAtCursor(text: string) {
  const el = textarea()
  if (!el) {
    model.value += text
    return
  }
  await applyToTextarea(el, insertEdit(el.selectionStart, el.selectionEnd, text))
}

// Replaces the first `search` in the text, wherever the user's cursor is now,
// and keeps that cursor where it was. False when `search` is gone.
async function replaceText(search: string, replacement: string): Promise<boolean> {
  const index = model.value.indexOf(search)
  const next = replaceFirst(model.value, search, replacement)
  if (next === null) return false

  const el = textarea()
  const focused = !!el && document.activeElement === el
  const start = el?.selectionStart ?? 0
  const end = el?.selectionEnd ?? 0
  model.value = next
  if (el && focused) {
    await nextTick()
    el.setSelectionRange(
      shiftForReplace(start, index, search.length, replacement.length),
      shiftForReplace(end, index, search.length, replacement.length),
    )
  }
  return true
}

defineExpose({ insertAtCursor, replaceText })

function onKeydown(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
  const action = SHORTCUTS[event.key.toLowerCase()]
  if (!action) return
  event.preventDefault()
  format(action)
}

// The help popover: what the renderer supports (utils/markdown.ts).
const HELP: [string, string][] = [
  ['**bold**  _italic_', 'Bold and italic'],
  ['## Heading', 'Headings, # to ######'],
  ['[text](https://example.com)', 'Link (http, https, mailto)'],
  ['![alt](/rails/active_storage/…)', 'Image: use Insert image (uploads only)'],
  ['`code`', 'Inline code'],
  ['```ruby … ```', 'Code block with highlighting'],
  ['- item   1. item', 'Lists'],
  ['> quote', 'Quote'],
  ['| a | b |', 'Tables'],
]
</script>

<template>
  <div class="md-editor" :class="{ 'md-editor-split': mode === 'split' }">
    <a-tabs v-model:active-key="mode" size="small" class="md-tabs">
      <a-tab-pane key="write" tab="Write" />
      <a-tab-pane key="preview" tab="Preview" />
      <a-tab-pane v-if="wide" key="split" tab="Side by side" />
      <template #rightExtra>
        <a-popover title="Markdown supported" trigger="click" placement="bottomRight">
          <template #content>
            <table class="md-help">
              <tbody>
                <tr v-for="[syntax, meaning] in HELP" :key="syntax">
                  <td><code>{{ syntax }}</code></td>
                  <td>{{ meaning }}</td>
                </tr>
              </tbody>
            </table>
            <p class="md-help-note">
              HTML tags are shown as text. Code blocks highlight ruby, javascript, typescript, bash, json, sql, html
              and css.
            </p>
          </template>
          <a-button type="link" size="small">
            <template #icon><QuestionCircleOutlined /></template>
            Markdown supported
          </a-button>
        </a-popover>
      </template>
    </a-tabs>

    <div v-show="mode !== 'preview'" class="md-toolbar" role="toolbar" aria-label="Formatting">
      <a-tooltip v-for="tool in TOOLS" :key="tool.action" :title="toolTitle(tool)" :mouse-enter-delay="0.4">
        <!-- mousedown.prevent: the textarea keeps its focus and selection. -->
        <a-button
          type="text"
          size="small"
          :aria-label="tool.label"
          :disabled="disabled || mode === 'preview'"
          @mousedown.prevent
          @click="format(tool.action)"
        >
          <template #icon><component :is="tool.icon" /></template>
        </a-button>
      </a-tooltip>
      <slot name="toolbar" />
    </div>

    <div class="md-panes">
      <!-- v-show, not v-if: the textarea keeps its undo history and selection. -->
      <div v-show="mode !== 'preview'" ref="writePane" class="md-write">
        <a-textarea
          v-model:value="model"
          class="md-textarea"
          :auto-size="{ minRows: 14, maxRows: mode === 'split' ? 30 : 40 }"
          :placeholder="placeholder"
          :disabled="disabled"
          spellcheck="true"
          @keydown="onKeydown"
        />
      </div>
      <div v-if="mode !== 'write'" class="md-preview" aria-live="polite">
        <MarkdownContent v-if="previewSource.trim()" :source="previewSource" />
        <a-typography-text v-else type="secondary">Nothing to preview yet.</a-typography-text>
      </div>
    </div>

    <div class="md-count" :class="{ 'md-count-over': length > BODY_MAX }">
      {{ length.toLocaleString('en-US') }} / {{ BODY_MAX.toLocaleString('en-US') }} characters
    </div>
  </div>
</template>

<style scoped>
.md-tabs :deep(.ant-tabs-nav) {
  margin-bottom: 0;
}
.md-tabs :deep(.ant-tabs-content-holder) {
  display: none; /* the panes are only tab labels; the content is below */
}
.md-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 4px 0;
}
.md-panes {
  display: grid;
  gap: 16px;
}
.md-editor-split .md-panes {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}
.md-textarea {
  font-family: SFMono-Regular, Consolas, 'Liberation Mono', Menlo, Courier, monospace;
  font-size: 14px;
  line-height: 1.6;
}
.md-preview {
  min-height: 200px;
  padding: 12px 16px;
  border: 1px solid #f0f0f0;
  border-radius: 8px;
  background: #fff;
  overflow: auto;
}
.md-editor:not(.md-editor-split) .md-preview {
  margin-top: 8px;
}
.md-editor-split .md-preview {
  max-height: 760px; /* about as tall as the 30-row textarea */
}
.md-count {
  margin-top: 4px;
  color: rgba(0, 0, 0, 0.45);
  font-size: 12px;
  text-align: right;
}
.md-count-over {
  color: #ff4d4f;
}
.md-help {
  border-collapse: collapse;
  font-size: 13px;
}
.md-help td {
  padding: 3px 12px 3px 0;
  vertical-align: top;
}
.md-help code {
  font-family: SFMono-Regular, Consolas, 'Liberation Mono', Menlo, Courier, monospace;
  white-space: nowrap;
}
.md-help-note {
  max-width: 340px;
  margin: 8px 0 0;
  color: rgba(0, 0, 0, 0.45);
  font-size: 12px;
}
</style>
