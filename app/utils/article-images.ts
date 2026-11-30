import { fullMessages, toApiError } from './api-errors'
import { IMAGE_TYPES } from './article-form'

// Images inside the article body, as pure helpers for ArticleForm's
// "Insert image" button:
//   pick a file -> insert UPLOADING_PLACEHOLDER at the cursor ->
//   POST /api/v1/article_images (multipart field `image`) -> replace the
//   placeholder with ![alt](url), alt = the file name without its extension.
//   On failure: remove the placeholder and show uploadErrorMessage().
//
// The API returns a relative /rails/active_storage/representations/proxy/...
// URL, the only kind of image renderMarkdown shows (isOwnImagePath). Saving
// the article attaches the uploads its body uses; uploads that never make it
// into a saved body stay on the server (Rails README "Known limitations").

export const UPLOADING_PLACEHOLDER = '![Uploading…]()'

// The accept attribute of the file input: the types Rails accepts.
export const IMAGE_ACCEPT = IMAGE_TYPES.join(',')

// "my photo.final.JPG" -> "my photo.final". Brackets and backslashes are
// escaped, since they would end the Markdown image label early.
export function altFromFileName(name: string): string {
  const base = name.replace(/\.[^./\\]*$/, '').replace(/\s+/g, ' ').trim() || 'image'
  return base.replace(/[\\[\]]/g, '\\$&')
}

export function imageMarkdown(fileName: string, url: string): string {
  return `![${altFromFileName(fileName)}](${url})`
}

// text with the first `search` replaced, or null when it isn't there any more
// (the user deleted the placeholder while the upload was running).
export function replaceFirst(text: string, search: string, replacement: string): string | null {
  const index = text.indexOf(search)
  if (index === -1) return null
  return text.slice(0, index) + replacement + text.slice(index + search.length)
}

// The multipart body for POST /article_images. Never set Content-Type
// yourself: fetch adds the boundary.
export function imageUploadFormData(file: File): FormData {
  const data = new FormData()
  data.append('image', file, file.name)
  return data
}

// One sentence for a failed upload. A 422 lists Rails' messages for the file
// ("Image must be 5 MB or smaller"); everything else (403 unverified email,
// 429, network) uses the normal summary.
export function uploadErrorMessage(error: unknown): string {
  const apiError = toApiError(error)
  const details = apiError.status === 422 ? fullMessages(apiError.errors).join(' ') : ''
  return `The image could not be uploaded. ${details || apiError.message}`
}
