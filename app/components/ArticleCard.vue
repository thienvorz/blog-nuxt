<script setup lang="ts">
import { LockOutlined } from '@ant-design/icons-vue'

import type { ArticleListItem } from '~/types'

// One article in a list (articles, search results, a user's profile), inside
// <ArticleCardList>. The page loads the liked state of the hearts
// (useArticleStates).
//
// The whole card opens the article without nesting links: the title link's
// ::after stretches over the card, and the author link, the time tooltip, the
// heart, the comment link and the bookmark sit above it (.card-raised). Tab
// reaches the author, the title (focus ring around the whole card), the
// heart, the comments and the bookmark.
const props = withDefaults(
  defineProps<{
    article: ArticleListItem
    // Hide the author, e.g. on that author's own profile page.
    hideAuthor?: boolean
    // Search results: mark this query in the title and the excerpt.
    highlight?: string
    // The title's heading level, one below the list's heading.
    headingLevel?: 2 | 3 | 4
    // Saved articles page: when the user saved it (bookmarked_at). The footer
    // then says "Saved <time>", or, once the bookmark is removed, "Removed
    // from saved · Undo" with the card dimmed, until the page loads again.
    savedAt?: string
  }>(),
  { highlight: undefined, headingLevel: 3, savedAt: undefined },
)

const themeVars = useThemeVars()
const states = useArticleStatesStore()

const savedList = computed(() => props.savedAt !== undefined)
const bookmark = computed(() => states.bookmarkView(props.article))
const removed = computed(() => savedList.value && !bookmark.value.bookmarked)
// Undo saves it again: a new bookmark, so its time is the response's.
const savedTime = computed(() => states.bookmarkedAt(props.article.id) ?? props.savedAt ?? '')

function undo() {
  if (removed.value) states.toggleBookmark(props.article)
}

const href = computed(() => articlePath(props.article))
const headingTag = computed(() => `h${props.headingLevel}`)

// If an image variant cannot be served (e.g. libvips is missing on the API),
// show the card without it instead of a broken image. An image that failed
// before hydration attached @error is caught on mount.
const coverFailed = ref(false)
const coverImage = ref<HTMLImageElement | null>(null)
onMounted(() => {
  const image = coverImage.value
  if (image?.complete && image.naturalWidth === 0) coverFailed.value = true
})
const showCover = computed(() => !!props.article.cover_image && !coverFailed.value)
</script>

<template>
  <article class="card" :class="{ 'card-removed': removed }" :style="themeVars">
    <div class="card-body">
      <div class="card-meta">
        <template v-if="!hideAuthor">
          <span class="card-raised card-author">
            <UserChip :username="article.author.username" :avatar-url="article.author.avatar?.tiny" :size="24" />
          </span>
          <span aria-hidden="true">·</span>
        </template>
        <span class="card-raised"><RelativeTime :iso="article.created_at" /></span>
      </div>

      <component :is="headingTag" class="card-title">
        <NuxtLink :to="href" class="card-link"><HighlightText :text="article.title" :query="highlight" /></NuxtLink>
      </component>

      <!-- Plain text from the API (Markdown already stripped): never v-html. -->
      <p v-if="article.excerpt" class="card-excerpt"><HighlightText :text="article.excerpt" :query="highlight" /></p>

      <!-- Server-rendered counts; the heart's and the bookmark's state come later
           (useArticleStates on the page). The bookmark sits apart, at the right end. -->
      <div class="card-footer">
        <LikeButton :article="article" class="card-raised" />
        <CommentCount :count="article.comments_count" :to="`${href}#comments`" class="card-raised" />
        <!-- Lists only include private articles for their author. -->
        <a-tag v-if="article.status === 'private'" color="orange" class="card-tag">
          <template #icon><LockOutlined /></template>
          Private
        </a-tag>
        <span class="card-end">
          <span v-if="savedList" class="card-raised card-saved" aria-live="polite">
            <template v-if="removed">
              Removed from saved<span aria-hidden="true"> · </span>
              <a-button type="link" size="small" class="card-undo" :disabled="bookmark.pending" @click.prevent.stop="undo">
                Undo
              </a-button>
            </template>
            <template v-else>Saved <RelativeTime :iso="savedTime" /></template>
          </span>
          <BookmarkButton :article="article" class="card-raised" />
        </span>
      </div>
    </div>

    <!-- The 800×450 "card" variant. Decorative: the title link names the article. -->
    <div v-if="showCover" class="card-cover">
      <img
        ref="coverImage"
        :src="article.cover_image!.card"
        alt=""
        loading="lazy"
        width="800"
        height="450"
        @error="coverFailed = true"
      />
    </div>
  </article>
</template>

<style scoped>
.card {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: var(--token-padding-lg);
  padding: var(--token-padding-lg);
  border: 1px solid var(--token-color-border);
  border-radius: var(--token-radius-lg);
  background: var(--token-color-bg-container);
  box-shadow: var(--token-shadow);
  transition:
    box-shadow var(--token-motion-duration) var(--token-motion-ease),
    transform var(--token-motion-duration) var(--token-motion-ease);
}
.card:hover {
  box-shadow: var(--token-shadow-hover);
  transform: translateY(-2px);
}

.card-body {
  flex: 1;
  min-width: 0;
}

.card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--token-margin-xs);
  margin-bottom: var(--token-margin-sm);
  color: var(--token-color-text-tertiary);
  font-size: var(--token-font-size-sm);
  line-height: 24px;
}
.card-author {
  min-width: 0;
  max-width: 100%;
}
.card-author :deep(.user-chip) {
  color: var(--token-color-text);
  font-weight: 500;
}
.card-author :deep(.user-chip:hover) {
  color: var(--token-color-primary);
}

.card-title {
  display: -webkit-box;
  margin: 0 0 var(--token-margin-xs);
  overflow: hidden;
  font-size: var(--token-font-size-title);
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}
.card-link {
  color: var(--token-color-text);
  transition: color var(--token-motion-duration) var(--token-motion-ease);
}
.card:hover .card-link,
.card-link:focus-visible {
  color: var(--token-color-primary);
}
/* The whole card is the article link. */
.card-link::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--token-radius-lg);
}
.card-link:focus-visible {
  outline: none;
}
.card-link:focus-visible::after {
  outline: var(--token-focus-width) solid var(--token-color-primary);
  outline-offset: 2px;
}

.card-excerpt {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--token-color-text-secondary);
  line-height: 1.6;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}

.card-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--token-margin-xs);
  /* Buttons have their own padding: line their icons up with the text. */
  margin: var(--token-margin-sm) -4px 0 -6px;
}
/* The bookmark (and on the Saved page its note) apart, at the right end. */
.card-end {
  display: inline-flex;
  align-items: center;
  gap: var(--token-margin-xxs);
  margin-inline-start: auto;
  min-width: 0;
}
.card-saved {
  color: var(--token-color-text-tertiary);
  font-size: var(--token-font-size-sm);
  white-space: nowrap;
}
.card-undo {
  height: auto;
  padding: 0 2px;
  font-size: inherit;
}
/* Removed on the Saved page: dimmed until the next load, Undo stays clear. */
.card-removed .card-meta,
.card-removed .card-title,
.card-removed .card-excerpt,
.card-removed .card-cover {
  opacity: 0.45;
}
.card-tag {
  margin-inline: var(--token-margin-xs) 0;
}

/* Interactive parts above the stretched article link. */
.card-raised {
  position: relative;
  z-index: 1;
}

.card-cover {
  flex: none;
  width: 200px;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: var(--token-radius);
  background: var(--token-color-fill);
}
.card-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

@media (max-width: 767.98px) {
  .card {
    flex-direction: column;
    align-items: stretch;
    gap: var(--token-padding);
    padding: var(--token-padding);
  }
  .card-cover {
    order: -1;
    width: 100%;
  }
  .card-excerpt {
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
}

@media (prefers-reduced-motion: reduce) {
  .card,
  .card-link {
    transition: none;
  }
  .card:hover {
    transform: none;
  }
}
</style>
