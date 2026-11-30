import { describe, expect, it } from 'vitest'

import {
  IMAGE_ACCEPT,
  UPLOADING_PLACEHOLDER,
  altFromFileName,
  imageMarkdown,
  imageUploadFormData,
  replaceFirst,
  uploadErrorMessage,
} from '../../app/utils/article-images'
import { isOwnImagePath, renderMarkdown } from '../../app/utils/markdown'

const URL_FROM_API =
  '/rails/active_storage/representations/proxy/eyJfcmFpbHMiOnsiZGF0YSI6NywicHVyIjoiYmxvYl9pZCJ9fQ==--7942e30c/eyJfcmFpbHMiOnsiZGF0YSI6e319--ffbabb96/image.jpg'

describe('UPLOADING_PLACEHOLDER', () => {
  it('is the agreed Markdown and renders as text, not an image', () => {
    expect(UPLOADING_PLACEHOLDER).toBe('![Uploading…]()')
    expect(renderMarkdown(UPLOADING_PLACEHOLDER)).toBe('<p>Uploading…</p>\n')
  })
})

describe('altFromFileName', () => {
  it.each([
    ['cat.jpg', 'cat'],
    ['My Photo.PNG', 'My Photo'],
    ['archive.final.webp', 'archive.final'],
    ['no-extension', 'no-extension'],
    ['  spaced   out .jpg', 'spaced out'],
    ['.jpg', 'image'],
    ['', 'image'],
  ])('%s -> %s', (name, alt) => {
    expect(altFromFileName(name)).toBe(alt)
  })

  it('escapes characters that would end the image label', () => {
    expect(altFromFileName('a [draft] \\ b].png')).toBe('a \\[draft\\] \\\\ b\\]')
  })
})

describe('imageMarkdown', () => {
  it('builds ![alt](url) that renders as an own image with that alt', () => {
    const markdown = imageMarkdown('Sunset [v2].jpg', URL_FROM_API)
    expect(markdown).toBe(`![Sunset \\[v2\\]](${URL_FROM_API})`)
    const html = renderMarkdown(markdown)
    expect(html).toContain(`src="${URL_FROM_API}"`)
    expect(html).toContain('alt="Sunset [v2]"')
    expect(isOwnImagePath(URL_FROM_API)).toBe(true)
  })
})

describe('replaceFirst', () => {
  it('replaces only the first occurrence', () => {
    expect(replaceFirst('a X b X', 'X', 'Y')).toBe('a Y b X')
    expect(replaceFirst(`Intro ${UPLOADING_PLACEHOLDER} end`, UPLOADING_PLACEHOLDER, '')).toBe('Intro  end')
  })

  it('returns null when the text is gone', () => {
    expect(replaceFirst('nothing here', UPLOADING_PLACEHOLDER, 'x')).toBeNull()
  })
})

describe('imageUploadFormData', () => {
  it('sends the file as `image` with its name', () => {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'cat.jpg', { type: 'image/jpeg' })
    const sent = imageUploadFormData(file).get('image')
    expect(sent).toBeInstanceOf(File)
    expect((sent as File).name).toBe('cat.jpg')
    expect([...imageUploadFormData(file).keys()]).toEqual(['image'])
  })
})

describe('IMAGE_ACCEPT', () => {
  it('lists the types Rails accepts', () => {
    expect(IMAGE_ACCEPT).toBe('image/jpeg,image/png,image/webp')
  })
})

describe('uploadErrorMessage', () => {
  const failure = (status: number, errors: Record<string, string[]>) => ({ statusCode: status, data: { errors } })

  it('lists the validation messages for a 422', () => {
    expect(uploadErrorMessage(failure(422, { image: ['must be 5 MB or smaller'] }))).toBe(
      'The image could not be uploaded. Image must be 5 MB or smaller',
    )
  })

  it('shows the email verification sentence for a 403', () => {
    expect(
      uploadErrorMessage(failure(403, { email_verification: ['Verify your email address to create articles and comments'] })),
    ).toBe('The image could not be uploaded. Verify your email address to create articles and comments')
  })

  it('explains network errors and rate limits', () => {
    expect(uploadErrorMessage(new TypeError('fetch failed'))).toBe(
      'The image could not be uploaded. Network error: could not reach the server.',
    )
    expect(uploadErrorMessage(failure(429, { base: ['Too many requests: try again later'] }))).toMatch(
      /^The image could not be uploaded\. Too many requests/,
    )
  })
})
