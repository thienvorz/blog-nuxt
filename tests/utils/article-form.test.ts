import { describe, expect, it } from 'vitest'

import {
  BODY_MAX,
  IMAGE_MAX_BYTES,
  IMAGE_SIZE_MESSAGE,
  IMAGE_TYPE_MESSAGE,
  articleFormData,
  bodyLength,
  checkImageFile,
  detectImageType,
  validateBody,
  validateTitle,
} from '../../app/utils/article-form'

describe('validateTitle (presence)', () => {
  it('accepts a title', () => expect(validateTitle('Hello')).toBeNull())
  it.each(['', '   '])('rejects %j', (value) => expect(validateTitle(value)).toBe("can't be blank"))
})

describe('bodyLength (as Rails counts the multipart body)', () => {
  it('counts code points, not UTF-16 units', () => {
    expect(bodyLength('😀😀')).toBe(2)
  })

  it('counts a line break as two characters (multipart sends CRLF)', () => {
    expect(bodyLength('a\nb')).toBe(4)
    expect(bodyLength('a\r\nb')).toBe(4)
  })

  it('matches what FormData actually sends', async () => {
    const value = 'line one\nline two\n\n😀 end'
    const data = new FormData()
    data.append('v', value)
    const sent = await new Response(data).text()
    const match = sent.match(/name="v"\r\n\r\n([\s\S]*)\r\n--/)
    expect(match).not.toBeNull()
    expect([...match![1]!].length).toBe(bodyLength(value))
  })
})

describe('validateBody (presence, 10..50,000)', () => {
  it('accepts 10 characters', () => expect(validateBody('0123456789')).toBeNull())
  it('accepts the maximum', () => expect(validateBody('a'.repeat(BODY_MAX))).toBeNull())

  it.each([
    ['', "can't be blank"],
    ['  \n ', "can't be blank"],
    ['too short', 'is too short (minimum is 10 characters)'],
    ['a'.repeat(BODY_MAX + 1), 'is too long (maximum is 50,000 characters)'],
    // 25,000 line breaks are 50,000 characters once sent as CRLF.
    ['a' + '\n'.repeat(25_000), 'is too long (maximum is 50,000 characters)'],
  ])('rejects %#', (value, message) => {
    expect(validateBody(value)).toBe(message)
  })
})

// Files that start like the real formats (the signature is all that is
// checked), padded to 64 bytes.
const SIGNATURES: { [name: string]: number[] } = {
  'cover.jpg': [0xff, 0xd8, 0xff, 0xe0],
  'avatar.png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'photo.webp': [0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50],
  'image.gif': [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
  'not_an_image.png': [...new TextEncoder().encode('just some text')],
}
function fixture(name: string): Uint8Array {
  const bytes = new Uint8Array(64)
  bytes.set(SIGNATURES[name]!)
  return bytes
}

describe('detectImageType (signature bytes, like ImageAttachment)', () => {
  it.each([
    ['cover.jpg', 'image/jpeg'],
    ['avatar.png', 'image/png'],
    ['photo.webp', 'image/webp'],
    ['image.gif', null],
    ['not_an_image.png', null],
  ])('%s -> %s', (name, type) => {
    expect(detectImageType(fixture(name).slice(0, 12))).toBe(type)
  })

  it('rejects empty and RIFF files that are not WebP', () => {
    expect(detectImageType(new Uint8Array())).toBeNull()
    expect(detectImageType(new TextEncoder().encode('RIFF....WAVE'))).toBeNull()
  })
})

describe('checkImageFile', () => {
  it('accepts a real image whatever its name or declared type', async () => {
    const file = new File([fixture('cover.jpg')], 'photo.txt', { type: 'text/plain' })
    expect(await checkImageFile(file)).toEqual([])
  })

  it('rejects a renamed text file', async () => {
    const file = new File([fixture('not_an_image.png')], 'not_an_image.png', { type: 'image/png' })
    expect(await checkImageFile(file)).toEqual([IMAGE_TYPE_MESSAGE])
  })

  it('rejects a file over 5 MB, and reports both problems', async () => {
    const png = fixture('avatar.png')
    const big = new File([png, new Uint8Array(IMAGE_MAX_BYTES)], 'big.png')
    expect(await checkImageFile(big)).toEqual([IMAGE_SIZE_MESSAGE])

    const bigGif = new File([fixture('image.gif'), new Uint8Array(IMAGE_MAX_BYTES)], 'big.gif')
    expect(await checkImageFile(bigGif)).toEqual([IMAGE_TYPE_MESSAGE, IMAGE_SIZE_MESSAGE])
  })

  it('accepts exactly 5 MB', async () => {
    const png = fixture('avatar.png')
    const file = new File([png, new Uint8Array(IMAGE_MAX_BYTES - png.length)], 'max.png')
    expect(await checkImageFile(file)).toEqual([])
  })
})

describe('articleFormData', () => {
  const base = { title: 'T', body: 'Body text!', status: 'private' as const }

  it('sends the fields under article[...]', () => {
    const data = articleFormData(base)
    expect([...data.keys()]).toEqual(['article[title]', 'article[body]', 'article[status]'])
    expect(data.get('article[status]')).toBe('private')
  })

  it('sends a new cover image with its filename', () => {
    const file = new File([fixture('cover.jpg')], 'cover.jpg', { type: 'image/jpeg' })
    const data = articleFormData({ ...base, cover_image: file })
    const sent = data.get('article[cover_image]')
    expect(sent).toBeInstanceOf(File)
    expect((sent as File).name).toBe('cover.jpg')
    expect(data.has('article[remove_cover_image]')).toBe(false)
  })

  it('sends remove_cover_image only without a new file', () => {
    expect(articleFormData({ ...base, remove_cover_image: true }).get('article[remove_cover_image]')).toBe('true')

    const file = new File([fixture('cover.jpg')], 'cover.jpg')
    const both = articleFormData({ ...base, cover_image: file, remove_cover_image: true })
    expect(both.has('article[remove_cover_image]')).toBe(false)
    expect(both.has('article[cover_image]')).toBe(true)
  })

  it('leaves the image alone by default', () => {
    const data = articleFormData({ ...base, cover_image: null, remove_cover_image: false })
    expect(data.has('article[cover_image]')).toBe(false)
    expect(data.has('article[remove_cover_image]')).toBe(false)
  })
})
