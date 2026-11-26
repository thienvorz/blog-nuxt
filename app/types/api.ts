// Shapes shared by every endpoint of the Rails API.

// `meta` of the paginated lists: GET /articles and GET /users/:username
// (Paginatable concern: per_page defaults to 10, max 100).
export interface PaginationMeta {
  page: number
  per_page: number
  total_count: number
  total_pages: number
}

// Every Rails error response is { "errors": { "<field>": ["message", ...] } }.
// "base" holds errors that are not about one field ("Invalid email or
// password", "Request origin not allowed", ...).
export interface ValidationErrors {
  [field: string]: string[]
}

export interface ApiErrorResponse {
  errors: ValidationErrors
}
