import type { PaginationMeta } from './api'
import type { ArticleAuthor } from './user'

// Visible::VALID_STATUSES (articles and comments)
export type Status = 'public' | 'private' | 'archived'

// ArticleSerializer cover_image: null when there is none.
// card: 800×450 (16:9, cropped) for lists; detail: fits 1600×900, never cropped.
export interface CoverImage {
  card: string
  detail: string
}

// The keys shared by both article shapes (ArticleSerializer.attributes).
interface ArticleBase {
  id: number
  title: string
  status: Status
  user_id: number
  author: ArticleAuthor
  cover_image: CoverImage | null
  created_at: string
  updated_at: string
}

// ArticleSerializer.call (GET /articles/:id, create, update): the raw Markdown
// body, exactly as the author typed it. Render it only with renderMarkdown().
export interface Article extends ArticleBase {
  body: string
}

// ArticleSerializer.list_item (GET /articles, GET /users/:username): a
// plain-text `excerpt` (at most 200 characters) instead of the body. Show it
// as text, never as HTML.
export interface ArticleListItem extends ArticleBase {
  excerpt: string
}

// Sent as multipart/form-data under "article[...]" for create and update.
export interface ArticleParams {
  title: string
  body: string
  status: Status
  // A new image; null/undefined leaves the current one unchanged.
  cover_image?: File | null
  // Removes the current cover image (update only; a new file wins over it).
  remove_cover_image?: boolean
}

// GET /articles (and GET /articles?q=... for a search: then meta.query echoes
// the query that was searched, after Rails trimmed it).
export interface ArticlesResponse {
  articles: ArticleListItem[]
  meta: PaginationMeta & { query?: string }
}
