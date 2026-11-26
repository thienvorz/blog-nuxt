import type { ArticleParams } from '~/types'

// Client-side checks that mirror the Rails Article model and ImageAttachment
// concern, so most mistakes show up before submitting. The API stays the
// authority: its 422 errors are shown next to the same fields.
// Validators return a message in Rails wording (without the field name) or null.

// Article::BODY_LENGTH
export const BODY_MIN = 10
export const BODY_MAX = 50_000

// ImageAttachment::CONTENT_TYPES and MAX_BYTE_SIZE (5.megabytes).
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024
export const IMAGE_TYPE_MESSAGE = 'must be a JPEG, PNG or WebP image'
export const IMAGE_SIZE_MESSAGE = 'must be 5 MB or smaller'

// The body's length as Rails counts it. Ruby counts characters (code
// points), not UTF-16 units. And multipart/form-data encoding turns every
// "\n" into "\r\n", so Rails receives (and stores) two characters per line
// break; the textarea's value only has "\n".
export function bodyLength(value: string): number {
  let length = 0
  let previous = ''
  for (const char of value) {
    length += char === '\n' && previous !== '\r' ? 2 : 1
    previous = char
  }
  return length
}

// validates :title, presence: true
export function validateTitle(value: string): string | null {
  return value.trim() ? null : "can't be blank"
}

// validates :body, presence: true, length: 10..50_000
export function validateBody(value: string): string | null {
  if (!value.trim()) return "can't be blank"
  const length = bodyLength(value)
  if (length < BODY_MIN) return `is too short (minimum is ${BODY_MIN} characters)`
  if (length > BODY_MAX) return `is too long (maximum is ${BODY_MAX.toLocaleString('en-US')} characters)`
  return null
}

// ImageAttachment.detect_content_type: the type from the file's leading
// bytes, never from its name or declared type.
export function detectImageType(head: Uint8Array): (typeof IMAGE_TYPES)[number] | null {
  const startsWith = (bytes: number[], offset = 0) => bytes.every((byte, i) => head[offset + i] === byte)
  if (startsWith([0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp'
  return null
}

// The same checks Rails runs on an upload, before sending it. Returns the
// messages (empty when the file is fine), like Rails, which reports both.
export async function checkImageFile(file: Blob): Promise<string[]> {
  const errors: string[] = []
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (!detectImageType(head)) errors.push(IMAGE_TYPE_MESSAGE)
  if (file.size > IMAGE_MAX_BYTES) errors.push(IMAGE_SIZE_MESSAGE)
  return errors
}

// "1.2 MB", "340 KB"
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

// The multipart/form-data body for POST /articles and PATCH /articles/:id.
// The cover image is only sent when there is a new one (an empty field would
// mean "no change" anyway); remove_cover_image only without a new file, since
// a new file wins. Never set Content-Type yourself: fetch adds the boundary.
export function articleFormData(params: ArticleParams): FormData {
  const data = new FormData()
  data.append('article[title]', params.title)
  data.append('article[body]', params.body)
  data.append('article[status]', params.status)
  if (params.cover_image) {
    data.append('article[cover_image]', params.cover_image, params.cover_image.name)
  } else if (params.remove_cover_image) {
    data.append('article[remove_cover_image]', 'true')
  }
  return data
}
