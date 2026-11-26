<script setup lang="ts">
import { UndoOutlined, UploadOutlined } from '@ant-design/icons-vue'

import type { Avatar } from '~/types'

// The user's avatar: pick, preview, replace, remove (like CoverImageInput).
// Nothing is uploaded here: the File goes into the profile form and is sent
// with it as multipart/form-data (utils/profile.ts).
//
// - v-model:file   a new image (File), or null for no change
// - v-model:remove remove the current avatar on save (a new file wins)
// - current        the user's current avatar, if any
// - name           the username, for the first-letter fallback
// - @invalid       the client-side check failed (Rails wording), or null
const file = defineModel<File | null>('file', { required: true })
const remove = defineModel<boolean>('remove', { default: false })
const props = defineProps<{ current: Avatar | null; name: string; disabled?: boolean }>()
const emit = defineEmits<{ invalid: [message: string | null] }>()

const ACCEPT = IMAGE_TYPES.join(',')

const fileUrl = ref<string | null>(null)
watch(
  file,
  (newFile) => {
    if (fileUrl.value) URL.revokeObjectURL(fileUrl.value)
    fileUrl.value = newFile ? URL.createObjectURL(newFile) : null
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  if (fileUrl.value) URL.revokeObjectURL(fileUrl.value)
})

// What the avatar will look like after saving: the new file, the current
// avatar, or (none or removed) the first letter.
const previewUrl = computed(() => fileUrl.value ?? (props.current && !remove.value ? props.current.thumb : null))
const removing = computed(() => !file.value && remove.value && props.current !== null)

function beforeUpload(picked: File) {
  pick(picked)
  return false // never upload by itself
}

async function pick(picked: File) {
  const errors = await checkImageFile(picked)
  if (errors.length > 0) {
    emit('invalid', errors.join(' and '))
    return
  }
  emit('invalid', null)
  file.value = picked
}

function removeImage() {
  emit('invalid', null)
  if (file.value) file.value = null
  else remove.value = true
}
</script>

<template>
  <div class="avatar-input">
    <UserAvatar :src="previewUrl" :name="name" :size="96" />
    <div class="avatar-side">
      <div class="avatar-actions">
        <a-upload :accept="ACCEPT" :show-upload-list="false" :before-upload="beforeUpload" :max-count="1" :disabled="disabled">
          <a-button :disabled="disabled">
            <template #icon><UploadOutlined /></template>
            {{ previewUrl ? 'Replace' : 'Upload image' }}
          </a-button>
        </a-upload>
        <a-button v-if="file && current && !remove" :disabled="disabled" @click="removeImage">
          <template #icon><UndoOutlined /></template>
          Keep current avatar
        </a-button>
        <a-button v-else-if="previewUrl" danger :disabled="disabled" @click="removeImage">Remove</a-button>
        <a-button v-if="removing" :disabled="disabled" @click="remove = false">
          <template #icon><UndoOutlined /></template>
          Undo remove
        </a-button>
      </div>
      <a-typography-text type="secondary" class="avatar-hint">
        <template v-if="file">New: {{ file.name }} ({{ formatBytes(file.size) }}), uploaded when you save.</template>
        <template v-else-if="removing">The avatar will be removed when you save.</template>
        <template v-else>JPEG, PNG or WebP, up to 5 MB. Cropped to a square.</template>
      </a-typography-text>
    </div>
  </div>
</template>

<style scoped>
.avatar-input {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
}
.avatar-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.avatar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.avatar-hint {
  font-size: 12px;
}
</style>
