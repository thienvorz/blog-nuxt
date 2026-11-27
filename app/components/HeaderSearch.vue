<script setup lang="ts">
import { HeartOutlined, LoadingOutlined, MessageOutlined, SearchOutlined } from '@ant-design/icons-vue'

import type { ArticleListItem, ArticlesResponse } from '~/types'

// The search box in the header, with live suggestions:
// - 300 ms after typing stops (2+ characters), the top 5 matches
//   (GET /articles?q=&per_page=5) with title and an excerpt snippet, the
//   matches marked. Picking one opens the article.
// - Enter (with no suggestion selected) or "See all results" opens
//   /articles?q=<query>.
// - Arrow keys move through the suggestions, Enter picks one, Escape closes
//   the dropdown (rc-select's keyboard handling); a second Escape clears.
// - Older responses never replace newer ones (useSearchSuggestions).
//
// AutoComplete (rc-select) generates element ids that differ between SSR and
// the browser, so it is rendered only on the client. The server renders a
// plain GET form to /articles of the same size, which also works before
// hydration and without JavaScript.
const { $api } = useNuxtApp()

const text = ref('')
const suggestions = useSearchSuggestions(text, (q, signal) =>
  $api<ArticlesResponse>('/articles', { query: { q, per_page: SUGGESTION_COUNT }, signal }),
)

const ALL = 'all'
const STATUS = 'status'
const ARTICLE_PREFIX = 'article:'

// Options hold primitives only: rc-select puts an option's extra fields on
// its element as attributes. The articles are looked up by id for rendering.
interface SearchOption {
  value: string
  label: string
  disabled?: boolean
}

const articlesById = computed(() => new Map(suggestions.articles.value.map((article) => [String(article.id), article])))

function articleFor(value: string): ArticleListItem | undefined {
  return value.startsWith(ARTICLE_PREFIX) ? articlesById.value.get(value.slice(ARTICLE_PREFIX.length)) : undefined
}

const options = computed<SearchOption[]>(() => {
  if (!suggestions.active.value) return []
  const q = suggestions.query.value
  if (suggestions.loading.value) return [{ value: STATUS, label: 'Searching…', disabled: true }]
  if (suggestions.status.value === 'error') {
    return [{ value: STATUS, label: 'Search failed. Press Enter to open the results page.', disabled: true }]
  }
  if (suggestions.articles.value.length === 0) return [{ value: STATUS, label: `No articles match “${q}”`, disabled: true }]
  const total = suggestions.total.value
  return [
    ...suggestions.articles.value.map((article) => ({ value: `${ARTICLE_PREFIX}${article.id}`, label: article.title })),
    { value: ALL, label: total === 1 ? 'See the result' : `See all ${total} results` },
  ]
})

const autoComplete = ref<{ blur: () => void }>()

function goToResults() {
  const q = normalizeSearchQuery(text.value)
  if (!isSearchable(q)) return
  autoComplete.value?.blur()
  navigateTo(searchLocation(q))
}

// Enter with a suggestion selected fires `select` and then `keydown`, in the
// same event: the flag keeps that Enter from also opening the results page.
let justSelected = false

function onSelect(value: unknown) {
  justSelected = true
  queueMicrotask(() => {
    justSelected = false
  })
  if (value === ALL) return goToResults()
  const article = articleFor(String(value))
  if (!article) return
  autoComplete.value?.blur()
  text.value = ''
  navigateTo(`/articles/${article.id}`)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.isComposing || justSelected) return
  goToResults()
}

// rc-select makes the input type="search", which the browser clears on
// Escape. With the dropdown open, Escape should only close it (rc-select
// does that); runs in the capture phase, before rc-select closes it.
const dropdownOpen = ref(false)
function onKeydownCapture(event: KeyboardEvent) {
  if (event.key === 'Escape' && dropdownOpen.value) event.preventDefault()
}
</script>

<template>
  <div class="header-search" role="search" @keydown.capture="onKeydownCapture">
    <ClientOnly>
      <!-- :value + @search (not v-model): picking an option must not put its
           value ("article:12") into the input. -->
      <a-auto-complete
        ref="autoComplete"
        :value="text"
        :options="options"
        :default-active-first-option="false"
        :dropdown-match-select-width="false"
        popup-class-name="header-search-popup"
        placement="bottomRight"
        class="header-search-input"
        @search="(value: string) => (text = value)"
        @select="onSelect"
        @dropdown-visible-change="(open: boolean) => (dropdownOpen = open)"
      >
        <!-- rc-select calls the input's own keydown after its handler, so a
             suggestion picked with Enter is already selected here. -->
        <a-input placeholder="Search articles" aria-label="Search articles" :maxlength="200" @keydown="onKeydown">
          <template #prefix><SearchOutlined class="header-search-icon" /></template>
        </a-input>

        <template #option="{ value, label }">
          <div v-if="articleFor(value)" class="suggestion">
            <div class="suggestion-title"><HighlightText :text="label" :query="suggestions.query.value" /></div>
            <div class="suggestion-excerpt">
              <HighlightText
                :text="snippetAround(articleFor(value)!.excerpt, suggestions.query.value)"
                :query="suggestions.query.value"
              />
            </div>
            <div class="suggestion-counts">
              <span :aria-label="`${articleFor(value)!.likes_count} likes`"><HeartOutlined /> {{ articleFor(value)!.likes_count }}</span>
              <span :aria-label="`${articleFor(value)!.comments_count} comments`"><MessageOutlined /> {{ articleFor(value)!.comments_count }}</span>
            </div>
          </div>
          <div v-else-if="value === ALL" class="suggestion-all">
            <SearchOutlined /> {{ label }} for “{{ suggestions.query.value }}”
          </div>
          <div v-else class="suggestion-status">
            <LoadingOutlined v-if="suggestions.loading.value" /> {{ label }}
          </div>
        </template>
      </a-auto-complete>

      <template #fallback>
        <form action="/articles" method="get" class="header-search-input">
          <a-input name="q" placeholder="Search articles" aria-label="Search articles" :maxlength="200">
            <template #prefix><SearchOutlined class="header-search-icon" /></template>
          </a-input>
        </form>
      </template>
    </ClientOnly>
  </div>
</template>

<style scoped>
.header-search-input {
  display: block;
  width: 240px;
}
.header-search-icon {
  color: rgba(0, 0, 0, 0.45);
}
</style>

<!-- The dropdown is teleported to <body>, so these styles are global. -->
<style>
.header-search-popup {
  width: min(420px, calc(100vw - 32px)) !important;
}
.header-search-popup .suggestion {
  padding: 2px 0;
  white-space: normal;
}
.header-search-popup .suggestion-title {
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.header-search-popup .suggestion-excerpt {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: rgba(0, 0, 0, 0.45);
  font-size: 12px;
  line-height: 18px;
  overflow-wrap: anywhere;
}
.header-search-popup .suggestion-counts {
  display: flex;
  gap: 12px;
  color: rgba(0, 0, 0, 0.45);
  font-size: 12px;
  line-height: 18px;
}
.header-search-popup .suggestion-all {
  color: #1677ff;
}
.header-search-popup .ant-select-item-option-disabled {
  cursor: default;
}
.header-search-popup .suggestion-status {
  color: rgba(0, 0, 0, 0.45);
  white-space: normal;
}
</style>
