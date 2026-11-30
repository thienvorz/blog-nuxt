// The Markdown editor's toolbar actions (components/MarkdownEditor.vue), as
// pure functions of the text and the selection, so they can be unit tested.
//
// Each action returns an Edit: replace text[from, to) with `insert`, then
// select [selectionStart, selectionEnd) in the new text. The component
// applies it with the browser's insertText command, so Ctrl+Z still works.
//
// Inline actions (bold, italic, inline code, link) wrap the selection, or
// insert a template with its placeholder selected. Line actions (heading,
// lists) prefix every selected line, or remove the prefix if all lines have
// it. The code block fences the selected lines.

export type FormatAction = 'bold' | 'italic' | 'heading' | 'link' | 'code' | 'codeBlock' | 'bulletList' | 'numberedList'

export interface Edit {
  from: number
  to: number
  insert: string
  selectionStart: number
  selectionEnd: number
}

export function applyEdit(text: string, edit: Edit): string {
  return text.slice(0, edit.from) + edit.insert + text.slice(edit.to)
}

// Replaces the selection with `insert` and puts the cursor right after it.
export function insertEdit(selectionStart: number, selectionEnd: number, insert: string): Edit {
  const from = Math.min(selectionStart, selectionEnd)
  const to = Math.max(selectionStart, selectionEnd)
  const cursor = from + insert.length
  return { from, to, insert, selectionStart: cursor, selectionEnd: cursor }
}

// Where a cursor position ends up after text[index, index + oldLength) is
// replaced by newLength characters: before it, unchanged; after it, shifted;
// inside it (the replaced text is gone), at its start.
export function shiftForReplace(position: number, index: number, oldLength: number, newLength: number): number {
  if (position <= index) return position
  if (position >= index + oldLength) return position + newLength - oldLength
  return index
}

// Wraps text[start, end) in before/after. With no selection, inserts
// before + placeholder + after and selects the placeholder.
function wrap(text: string, start: number, end: number, before: string, after: string, placeholder: string): Edit {
  const selected = text.slice(start, end)
  const inner = selected || placeholder
  return {
    from: start,
    to: end,
    insert: before + inner + after,
    selectionStart: start + before.length,
    selectionEnd: start + before.length + inner.length,
  }
}

// The longest run of backticks in a string (0 if none).
function longestBacktickRun(value: string): number {
  return Math.max(0, ...(value.match(/`+/g) ?? []).map((run) => run.length))
}

function inlineCode(text: string, start: number, end: number): Edit {
  const selected = text.slice(start, end)
  // Code containing backticks needs a longer fence, padded with spaces.
  const run = longestBacktickRun(selected)
  if (run === 0) return wrap(text, start, end, '`', '`', 'code')
  const fence = '`'.repeat(run + 1)
  return wrap(text, start, end, `${fence} `, ` ${fence}`, 'code')
}

function link(text: string, start: number, end: number): Edit {
  const selected = text.slice(start, end)
  const url = 'https://'
  if (!selected) {
    // [link text](https://) with "link text" selected.
    return wrap(text, start, end, '[', `](${url})`, 'link text')
  }
  // [selection](https://) with the URL selected, ready to be typed over.
  const insert = `[${selected}](${url})`
  const urlStart = start + selected.length + 3
  return { from: start, to: end, insert, selectionStart: urlStart, selectionEnd: urlStart + url.length }
}

// The full lines touched by the selection. A selection ending right after a
// newline (a triple-clicked line) does not include the next line.
function lineRange(text: string, start: number, end: number): { from: number; to: number } {
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end
  const from = text.lastIndexOf('\n', start - 1) + 1
  const newline = text.indexOf('\n', last)
  return { from, to: newline === -1 ? text.length : newline }
}

const HEADING = /^#{1,6} /
const BULLET = /^[-*+] /
const NUMBERED = /^\d+\. /

// Prefixes each line, or strips the prefix when every non-empty line already
// has it. `existing` matches the prefix to strip (also other heading levels,
// other bullets, other numbers).
function prefixLines(
  text: string,
  start: number,
  end: number,
  existing: RegExp,
  prefix: (index: number) => string,
): Edit {
  const { from, to } = lineRange(text, start, end)
  const lines = text.slice(from, to).split('\n')
  const content = lines.filter((line) => line.trim() !== '')
  const remove = content.length > 0 && content.every((line) => existing.test(line))

  let index = 0
  const insert = lines
    .map((line) => {
      if (remove) return line.replace(existing, '')
      // A single empty line still gets the prefix (to start typing after it);
      // empty lines inside a multi-line selection are left alone.
      if (line.trim() === '' && lines.length > 1) return line
      return prefix(index++) + line.replace(existing, '')
    })
    .join('\n')

  // One line with no selection: keep the cursor at the end of the line.
  if (start === end && lines.length === 1) {
    return { from, to, insert, selectionStart: from + insert.length, selectionEnd: from + insert.length }
  }
  return { from, to, insert, selectionStart: from, selectionEnd: from + insert.length }
}

function codeBlock(text: string, start: number, end: number): Edit {
  if (start === end) {
    // Insert a block on its own lines, with "code" selected.
    const before = start > 0 && text[start - 1] !== '\n' ? '\n' : ''
    const after = start < text.length && text[start] !== '\n' ? '\n' : ''
    const opening = `${before}\`\`\`\n`
    return {
      from: start,
      to: end,
      insert: `${opening}code\n\`\`\`${after}`,
      selectionStart: start + opening.length,
      selectionEnd: start + opening.length + 4,
    }
  }
  const { from, to } = lineRange(text, start, end)
  const selected = text.slice(from, to)
  // The fence must be longer than any backtick run in the code.
  const fence = '`'.repeat(Math.max(3, longestBacktickRun(selected) + 1))
  const insert = `${fence}\n${selected}\n${fence}`
  return { from, to, insert, selectionStart: from + fence.length + 1, selectionEnd: from + fence.length + 1 + selected.length }
}

export function formatEdit(text: string, selectionStart: number, selectionEnd: number, action: FormatAction): Edit {
  const start = Math.min(selectionStart, selectionEnd)
  const end = Math.max(selectionStart, selectionEnd)
  switch (action) {
    case 'bold':
      return wrap(text, start, end, '**', '**', 'bold text')
    case 'italic':
      return wrap(text, start, end, '_', '_', 'italic text')
    case 'code':
      return inlineCode(text, start, end)
    case 'link':
      return link(text, start, end)
    case 'codeBlock':
      return codeBlock(text, start, end)
    case 'heading':
      return prefixLines(text, start, end, HEADING, () => '## ')
    case 'bulletList':
      return prefixLines(text, start, end, BULLET, () => '- ')
    case 'numberedList':
      return prefixLines(text, start, end, NUMBERED, (index) => `${index + 1}. `)
  }
}
