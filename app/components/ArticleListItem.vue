<script setup lang="ts">
import type { ArticleListItem } from '~/types'

// One article in a vertical <a-list> (the article list, a user's profile).
// Use inside the list's renderItem slot. The page loads the liked state of its
// hearts with useLikedState.
const props = defineProps<{
  article: ArticleListItem
  // Hide the author, e.g. on that author's own profile page.
  hideAuthor?: boolean
  // Search results: mark this query in the title and the excerpt.
  highlight?: string
}>()

// If an image variant cannot be served (e.g. libvips is missing on the API),
// hide it instead of showing a broken image.
const coverFailed = ref(false)

const articlePath = computed(() => `/articles/${props.article.id}`)
</script>

<template>
  <a-list-item>
    <!-- The 800×450 "card" variant. AntD stacks `extra` below on narrow screens. -->
    <template v-if="article.cover_image && !coverFailed" #extra>
      <!-- The title link says the same, so screen readers and Tab skip this one. -->
      <NuxtLink :to="articlePath" tabindex="-1" aria-hidden="true" class="item-cover">
        <img :src="article.cover_image.card" alt="" loading="lazy" width="800" height="450" @error="coverFailed = true" />
      </NuxtLink>
    </template>

    <a-list-item-meta>
      <template #title>
        <NuxtLink :to="articlePath"><HighlightText :text="article.title" :query="highlight" /></NuxtLink>
        <StatusTag v-if="article.status !== 'public'" :status="article.status" class="item-tag" />
      </template>
      <template #description>
        <span class="item-byline">
          <template v-if="!hideAuthor">
            <UserChip :username="article.author.username" :avatar-url="article.author.avatar?.tiny" />
            <span aria-hidden="true">·</span>
          </template>
          <LocalTime :iso="article.created_at" />
        </span>
      </template>
    </a-list-item-meta>
    <!-- Plain text from the API (Markdown already stripped): never v-html. -->
    <p class="item-excerpt"><HighlightText :text="article.excerpt" :query="highlight" /></p>

    <!-- Server-rendered counts; the heart's liked state comes later (useLikedState on the page). -->
    <template #actions>
      <LikeButton :article="article" />
      <CommentCount :count="article.comments_count" :to="`${articlePath}#comments`" />
    </template>
  </a-list-item>
</template>

<style scoped>
.item-tag {
  margin-left: 8px;
}
.item-byline {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.item-excerpt {
  margin: 0;
  overflow-wrap: anywhere;
}
.item-cover {
  display: block;
  width: 240px;
  max-width: 100%;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: 8px;
  background: #fafafa;
}
.item-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
