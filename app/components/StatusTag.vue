<script setup lang="ts">
import type { Status } from '~/types'

defineProps<{ status: Status }>()

const COLORS: Record<Status, string> = {
  public: 'green',
  private: 'orange',
  archived: 'default',
}
</script>

<template>
  <a-tag :color="COLORS[status]">{{ status }}</a-tag>
</template>
