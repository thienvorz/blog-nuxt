import { describe, expect, it } from 'vitest'

import { applyEdit, formatEdit, insertEdit, shiftForReplace, type FormatAction } from '../../app/utils/markdown-editor'

describe('insertEdit', () => {
  it('inserts at the cursor and puts the cursor after the text', () => {
    const edit = insertEdit(3, 3, '![Uploading…]()')
    expect(applyEdit('abcdef', edit)).toBe('abc![Uploading…]()def')
    expect([edit.selectionStart, edit.selectionEnd]).toEqual([18, 18])
  })

  it('replaces a selection, also a backwards one', () => {
    expect(applyEdit('abcdef', insertEdit(4, 1, 'X'))).toBe('aXef')
  })
})

describe('shiftForReplace', () => {
  // "ab[PLACEHOLDER]cd": the placeholder is at 2, 11 characters, replaced by 30.
  it('keeps positions before the replaced text', () => {
    expect(shiftForReplace(0, 2, 11, 30)).toBe(0)
    expect(shiftForReplace(2, 2, 11, 30)).toBe(2)
  })

  it('shifts positions after it by the difference in length', () => {
    expect(shiftForReplace(13, 2, 11, 30)).toBe(32)
    expect(shiftForReplace(15, 2, 11, 0)).toBe(4)
  })

  it('moves positions inside it to its start', () => {
    expect(shiftForReplace(5, 2, 11, 30)).toBe(2)
  })
})

// Applies an action to a text where "[" and "]" mark the selection (or a
// single "|" the cursor), and returns the result marked the same way.
function run(marked: string, action: FormatAction): string {
  let text: string
  let start: number
  let end: number
  if (marked.includes('|')) {
    start = end = marked.indexOf('|')
    text = marked.replace('|', '')
  } else {
    start = marked.indexOf('[')
    end = marked.indexOf(']') - 1
    text = marked.replace('[', '').replace(']', '')
  }
  const edit = formatEdit(text, start, end, action)
  const result = applyEdit(text, edit)
  if (edit.selectionStart === edit.selectionEnd) {
    return result.slice(0, edit.selectionStart) + '|' + result.slice(edit.selectionStart)
  }
  return (
    result.slice(0, edit.selectionStart) +
    '[' +
    result.slice(edit.selectionStart, edit.selectionEnd) +
    ']' +
    result.slice(edit.selectionEnd)
  )
}

describe('inline actions', () => {
  it.each<[FormatAction, string, string]>([
    ['bold', 'a [word] b', 'a **[word]** b'],
    ['bold', 'a | b', 'a **[bold text]** b'],
    ['italic', '[word]', '_[word]_'],
    ['italic', '|', '_[italic text]_'],
    ['code', 'run [ls -la] now', 'run `[ls -la]` now'],
    ['code', '|', '`[code]`'],
    ['code', '[a`b]', '`` [a`b] ``'],
  ])('%s: %j -> %j', (action, input, expected) => {
    expect(run(input, action)).toBe(expected)
  })

  it('link without a selection selects the link text', () => {
    expect(run('|', 'link')).toBe('[[link text]](https://)')
  })
})

describe('link selection', () => {
  it('selects exactly the URL placeholder', () => {
    const text = 'see the docs here'
    const edit = formatEdit(text, 4, 12, 'link')
    const result = applyEdit(text, edit)
    expect(result).toBe('see [the docs](https://) here')
    expect(result.slice(edit.selectionStart, edit.selectionEnd)).toBe('https://')
  })
})

describe('line actions', () => {
  it.each<[FormatAction, string, string]>([
    ['heading', 'Intro|', '## Intro|'],
    ['heading', '## Intro|', 'Intro|'],
    ['heading', '### Intro|', 'Intro|'],
    ['heading', 'one\ntw|o\nthree', 'one\n## two|\nthree'],
    ['heading', '|', '## |'],
    ['bulletList', '[a\nb]', '[- a\n- b]'],
    ['bulletList', '[- a\n- b]', '[a\nb]'],
    ['bulletList', '[a\n\nb]', '[- a\n\n- b]'],
    ['bulletList', '[- a\nb]', '[- a\n- b]'],
    ['numberedList', '[a\nb\nc]', '[1. a\n2. b\n3. c]'],
    ['numberedList', '[1. a\n2. b]', '[a\nb]'],
    // A selection that starts mid-line covers the whole line.
    ['bulletList', 'x\nfi[rst\nsec]ond', 'x\n[- first\n- second]'],
  ])('%s: %j -> %j', (action, input, expected) => {
    expect(run(input, action)).toBe(expected)
  })

  it('a selection ending after a newline does not include the next line', () => {
    expect(run('[one\n]two', 'bulletList')).toBe('[- one]\ntwo')
  })
})

describe('code block', () => {
  it('inserts a block with "code" selected', () => {
    expect(run('|', 'codeBlock')).toBe('```\n[code]\n```')
  })

  it('puts the block on its own lines in the middle of a line', () => {
    expect(run('ab|cd', 'codeBlock')).toBe('ab\n```\n[code]\n```\ncd')
  })

  it('fences the selected lines', () => {
    expect(run('x\n[puts 1\nputs 2]\ny', 'codeBlock')).toBe('x\n```\n[puts 1\nputs 2]\n```\ny')
  })

  it('uses a longer fence when the code contains one', () => {
    expect(run('[```\nhi\n```]', 'codeBlock')).toBe('````\n[```\nhi\n```]\n````')
  })
})

it('accepts a reversed selection', () => {
  const edit = formatEdit('abc', 3, 0, 'bold')
  expect(applyEdit('abc', edit)).toBe('**abc**')
})
