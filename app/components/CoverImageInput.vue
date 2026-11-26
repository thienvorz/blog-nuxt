<script setup lang="ts">
import { InboxOutlined, UndoOutlined } from '@ant-design/icons-vue'

import type { CoverImage } from '~/types'

// The article's cover image: pick (click or drop), preview, replace, remove.
// Nothing is uploaded here: the chosen File goes into the article form and is
// sent with it as multipart/form-data (utils/article-form.ts).
//
// - v-model:file   a new image (File), or null for no change
// - v-model:remove remove the current image on save (ignored when there is a
//                  new file: a new file wins, as in the API)
// - current        the article's current image, if it has one
// - @invalid       a picked file failed the client-side check (type by its
//                  signature bytes, 5 MB); the message reads like Rails'
//                  ("must be a JPEG, PNG or WebP image"). @invalid(null) when
//                  a valid file was picked.
const file = defineModel<File | null>('file', { required: true })
const remove = defineModel<boolean>('remove', { default: false })
const props = defineProps<{ current: CoverImage | null; disabled?: boolean }>()
const emit = defineEmits<{ invalid: [message: string | null] }>()

const ACCEPT = IMAGE_TYPES.join(',')

// A local preview of the new file (an object URL, released when replaced or
// unmounted).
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

const previewUrl = computed(() => fileUrl.value ?? (props.current && !remove.value ? props.current.card : null))
const removing = computed(() => !file.value && remove.value && props.current !== null)

// Ant Design's Upload calls this for the picked file. Returning false stops
// it from uploading by itself; the check runs after that.
function beforeUpload(picked: File) {
  pick(picked)
  return false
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
  if (file.value) {
    // Drop the new file: back to the current image (unless it was removed).
    file.value = null
  } else {
    remove.value = true
  }
}

function undoRemove() {
  remove.value = false
}
</script>

<template>
  <div class="cover-input">
    <template v-if="previewUrl">
      <!-- 16:9 like the list card ("card" variant: 800×450, cropped). -->
      <div class="cover-frame">
        <img :src="previewUrl" alt="Cover image preview" class="cover-preview" />
      </div>
      <div class="cover-actions">
        <a-upload
          :accept="ACCEPT"
          :show-upload-list="false"
          :before-upload="beforeUpload"
          :max-count="1"
          :disabled="disabled"
        >
          <a-button :disabled="disabled">Replace</a-button>
        </a-upload>
        <!-- A new file over an image that stays: go back to that image. -->
        <a-button v-if="file && current && !remove" :disabled="disabled" @click="removeImage">
          <template #icon><UndoOutlined /></template>
          Keep current image
        </a-button>
        <a-button v-else danger :disabled="disabled" @click="removeImage">Remove</a-button>
        <a-typography-text v-if="file" type="secondary" class="cover-file">
          New: {{ file.name }} ({{ formatBytes(file.size) }}), uploaded when you save.
        </a-typography-text>
      </div>
    </template>

    <template v-else>
      <a-alert v-if="removing" type="warning" show-icon class="cover-removed" message="The cover image will be removed when you save.">
        <template #action>
          <a-button size="small" :disabled="disabled" @click="undoRemove">
            <template #icon><UndoOutlined /></template>
            Undo
          </a-button>
        </template>
      </a-alert>
      <a-upload-dragger
        :accept="ACCEPT"
        :show-upload-list="false"
        :before-upload="beforeUpload"
        :max-count="1"
        :disabled="disabled"
      >
        <p class="ant-upload-drag-icon"><InboxOutlined /></p>
        <p class="ant-upload-text">Click or drag an image here</p>
        <p class="ant-upload-hint">JPEG, PNG or WebP, up to 5 MB. Lists show it cropped to 16:9.</p>
      </a-upload-dragger>
    </template>
  </div>
</template>

<style scoped>
.cover-frame {
  max-width: 480px;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: 1px solid #f0f0f0;
  border-radius: 8px;
  background: #fafafa;
}
.cover-preview {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.cover-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.cover-file {
  font-size: 12px;
}
.cover-removed {
  margin-bottom: 8px;
}
</style>
