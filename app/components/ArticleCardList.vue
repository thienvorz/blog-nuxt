<script setup lang="ts">
import type { ArticleListItem, BookmarkedArticleListItem } from '~/types'

// The article cards of a page (articles, search results, profile). The page
// decides which loading state applies (useListLoading); SSR shows neither,
// it awaits the data.
// - loading: a different list is on its way: skeleton cards of the same shape.
// - stale: the same list is refetched: the cards stay, dimmed (skeletons if
//   there are none yet).
// - Loaded and empty: `emptyText`.
const props = withDefaults(
  defineProps<{
    articles: readonly (ArticleListItem | BookmarkedArticleListItem)[]
    loading?: boolean
    stale?: boolean
    emptyText?: string
    hideAuthor?: boolean
    highlight?: string
    headingLevel?: 2 | 3 | 4
    // Number of skeleton cards.
    skeletons?: number
    // The Saved articles page: cards show when each was saved (bookmarked_at).
    savedList?: boolean
  }>(),
  { emptyText: 'No articles yet', highlight: undefined, headingLevel: 3, skeletons: 3 },
)

const themeVars = useThemeVars()

const savedAtOf = (article: ArticleListItem | BookmarkedArticleListItem) =>
  props.savedList && 'bookmarked_at' in article ? article.bookmarked_at : undefined

const showSkeletons = computed(() => props.loading || (props.stale && props.articles.length === 0))
const busy = computed(() => props.loading || props.stale)
</script>

<template>
  <div class="card-list" :style="themeVars" :aria-busy="busy">
    <ul v-if="showSkeletons" class="card-items" aria-label="Loading articles">
      <li v-for="n in skeletons" :key="n" class="card-skeleton">
        <div class="card-skeleton-body">
          <div class="card-skeleton-meta">
            <a-skeleton-avatar active size="small" />
            <a-skeleton-input active size="small" class="card-skeleton-meta-line" />
          </div>
          <a-skeleton active :title="{ width: '75%' }" :paragraph="{ rows: 2, width: ['100%', '60%'] }" />
        </div>
        <a-skeleton-image class="card-skeleton-cover" />
      </li>
    </ul>

    <a-empty v-else-if="!busy && articles.length === 0" :description="emptyText" class="card-empty" />

    <ul v-else class="card-items" :class="{ 'card-items-stale': stale }">
      <li v-for="article in articles" :key="article.id">
        <ArticleCard
          :article="article"
          :hide-author="hideAuthor"
          :highlight="highlight"
          :heading-level="headingLevel"
          :saved-at="savedAtOf(article)"
        />
      </li>
    </ul>
  </div>
</template>

<style scoped>
.card-list {
  margin: var(--token-margin) 0;
}
.card-items {
  display: flex;
  flex-direction: column;
  gap: var(--token-margin);
  margin: 0;
  padding: 0;
  list-style: none;
}
.card-items-stale {
  opacity: 0.55;
  pointer-events: none;
  transition: opacity var(--token-motion-duration) var(--token-motion-ease);
}
.card-empty {
  margin: 48px 0;
}

.card-skeleton {
  display: flex;
  align-items: flex-start;
  gap: var(--token-padding-lg);
  padding: var(--token-padding-lg);
  border: 1px solid var(--token-color-border);
  border-radius: var(--token-radius-lg);
  background: var(--token-color-bg-container);
  box-shadow: var(--token-shadow);
}
.card-skeleton-body {
  flex: 1;
  min-width: 0;
}
.card-skeleton-meta {
  display: flex;
  align-items: center;
  gap: var(--token-margin-xs);
  margin-bottom: var(--token-margin-sm);
}
.card-skeleton-meta :deep(.ant-skeleton-input) {
  width: 160px;
  min-width: 0;
}
.card-skeleton-cover {
  flex: none;
  width: 200px;
}
.card-skeleton-cover :deep(.ant-skeleton-image) {
  width: 100%;
  height: auto;
  aspect-ratio: 16 / 9;
  border-radius: var(--token-radius);
}

@media (max-width: 767.98px) {
  .card-skeleton {
    flex-direction: column;
    align-items: stretch;
    gap: var(--token-padding);
    padding: var(--token-padding);
  }
  .card-skeleton-cover {
    order: -1;
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .card-items-stale {
    transition: none;
  }
}
</style>
