<script setup lang="ts">
// A bookmark ribbon, outlined or filled. Ant Design's icon set has no
// bookmark (BookOutlined is a book), so this is a static SVG shaped like Ant
// icons: the .anticon wrapper, 1em, currentColor, so buttons size and color
// it like their other icons.
defineProps<{ filled?: boolean }>()
</script>

<template>
  <span role="img" aria-hidden="true" class="anticon bookmark-icon">
    <svg viewBox="0 0 24 24" width="1em" height="1em" focusable="false">
      <path
        d="M6.5 3h11A1.5 1.5 0 0 1 19 4.5V21l-7-4.6L5 21V4.5A1.5 1.5 0 0 1 6.5 3z"
        :fill="filled ? 'currentColor' : 'none'"
        stroke="currentColor"
        stroke-width="2"
        stroke-linejoin="round"
      />
    </svg>
  </span>
</template>
