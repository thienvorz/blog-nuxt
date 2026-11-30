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
  // From the title, made by Rails only (on create and whenever the title
  // changes). Not unique.
  slug: string
  // "<id>-<slug>": the article's page is /articles/<path_param>
  // (utils/article-path.ts). Never build it in the frontend.
  path_param: string
  status: Status
  user_id: number
  author: ArticleAuthor
  cover_image: CoverImage | null
  // Likes from everybody (the current total when the article was fetched).
  likes_count: number
  // PUBLIC comments only, so the article's author sees the same number.
  comments_count: number
  // Always false for guests, so false in everything the server renders. The
  // hearts take the liked state from GET /me/article_states instead
  // (stores/article-states.ts). Articles have no bookmark field: bookmarks
  // are private.
  liked_by_me: boolean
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

// POST /article_images (Bearer, verified email, multipart field `image`):
// a relative /rails/active_storage/representations/proxy/... URL for the body
// Markdown, ![alt](url). It never expires (utils/article-images.ts).
export interface ArticleImageResponse {
  url: string
}

// GET /articles (and GET /articles?q=... for a search: then meta.query echoes
// the query that was searched, after Rails trimmed it).
export interface ArticlesResponse {
  articles: ArticleListItem[]
  meta: PaginationMeta & { query?: string }
}

// POST / DELETE /articles/:id/like (idempotent: send the state you want).
// likes_count is the current total, other users' likes included.
export interface LikeResponse {
  liked: boolean
  likes_count: number
}

// POST / DELETE /articles/:id/bookmark (idempotent). bookmarked_at is when
// the article was first saved (saving again keeps it); null after DELETE.
export interface BookmarkResponse {
  bookmarked: boolean
  bookmarked_at: string | null
}

// GET /me/bookmarks?page=&per_page= (Bearer): the user's saved articles, most
// recently saved first. Articles another author made private/archived are
// left out (and not counted) until they are public again; the user's own
// articles always stay. liked_by_me is the user's here (fetched with the token).
export interface BookmarkedArticleListItem extends ArticleListItem {
  // When the user first saved it.
  bookmarked_at: string
}

export interface BookmarksResponse {
  articles: BookmarkedArticleListItem[]
  meta: PaginationMeta
}

// GET /me/article_states?article_ids=1,2,3 (at most 100 distinct ids): the
// ones you have liked and bookmarked, in request order. Unknown or invisible
// ids are left out.
export interface ArticleStatesResponse {
  liked_article_ids: number[]
  bookmarked_article_ids: number[]
}
