<script setup lang="ts">
import type { Rule } from 'ant-design-vue/es/form'
import { Modal, message } from 'ant-design-vue'
import { PictureOutlined } from '@ant-design/icons-vue'

import type { Article, ArticleImageResponse, Status } from '~/types'

// Create (no `article`) or edit an article: POST /api/v1/articles or
// PATCH /api/v1/articles/:id, always multipart/form-data
// (utils/article-form.ts). Emits `saved` with the API's article; the page
// navigates. Validation errors (422) go next to their fields, including
// cover image errors; anything else (403, 404, network) above the form.
// A 403 errors.email_verification (the user's verified state was stale)
// adds Resend to that message and fetches /me again.
//
// Leaving with unsaved changes asks first (in-app navigation and closing the
// tab).
//
// "Insert image" (in the editor's toolbar) uploads one image at a time to
// POST /api/v1/article_images and writes ![alt](url) into the body at the
// cursor, with a placeholder while it uploads (utils/article-images.ts).
// Saving waits until the upload is done.
const props = defineProps<{ article?: Article | null }>()
const emit = defineEmits<{ saved: [article: Article] }>()

const { $api } = useNuxtApp()
const verification = useEmailVerificationStore()

const initial = {
  title: props.article?.title ?? '',
  body: props.article?.body ?? '',
  status: props.article?.status ?? ('public' as Status),
}
const form = reactive({
  ...initial,
  cover_image: null as File | null,
  remove_cover_image: false,
})

const FIELDS = ['title', 'body', 'status', 'cover_image'] as const
const serverErrors = useServerErrors(form, FIELDS)

const rules: Record<string, Rule[]> = {
  title: [ruleFrom('Title', validateTitle)],
  body: [ruleFrom('Body', validateBody)],
}

const STATUS_OPTIONS: { value: Status; label: string; help: string }[] = [
  { value: 'public', label: 'Public', help: 'Everyone can read it, and it is listed.' },
  { value: 'private', label: 'Private', help: 'Only you can see it. It is listed for you only.' },
  { value: 'archived', label: 'Archived', help: 'Only you can open it, and it is not listed anywhere.' },
]
const statusHelp = computed(() => STATUS_OPTIONS.find((option) => option.value === form.status)?.help)

// The cover image's own error: the client-side check, otherwise the API's.
const coverError = ref<string | null>(null)
const coverItemProps = computed(() =>
  coverError.value ? { validateStatus: 'error' as const, help: `Cover image ${coverError.value}` } : serverErrors.itemProps('cover_image'),
)

const submitting = ref(false)
const saved = ref(false)
// The last submit answered 403 errors.email_verification.
const needsVerification = ref(false)

const dirty = computed(
  () =>
    !saved.value &&
    (form.title !== initial.title ||
      form.body !== initial.body ||
      form.status !== initial.status ||
      form.cover_image !== null ||
      form.remove_cover_image),
)

async function onSubmit() {
  if (coverError.value) {
    scrollToError()
    return
  }
  submitting.value = true
  serverErrors.reset()
  needsVerification.value = false
  try {
    const body = articleFormData({
      title: form.title.trim(),
      body: form.body,
      status: form.status,
      cover_image: form.cover_image,
      remove_cover_image: form.remove_cover_image,
    })
    const article = props.article
      ? await $api<Article>(`/articles/${props.article.id}`, { method: 'PATCH', body })
      : await $api<Article>('/articles', { method: 'POST', body })
    saved.value = true
    emit('saved', article)
  } catch (error) {
    serverErrors.set(error)
    if (isEmailVerificationError(toApiError(error))) {
      needsVerification.value = true
      verification.refreshUser()
    }
    scrollToError()
  } finally {
    submitting.value = false
  }
}

// --- Insert image ----------------------------------------------------------
interface EditorHandle {
  insertAtCursor(text: string): Promise<void>
  replaceText(search: string, replacement: string): Promise<boolean>
}
const editor = ref<EditorHandle | null>(null)
const imageInput = ref<HTMLInputElement | null>(null)
const uploadingImage = ref(false)

function pickImage() {
  imageInput.value?.click()
}

async function onImagePicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // so picking the same file again fires `change` again
  if (!file || !editor.value || uploadingImage.value) return

  // The same checks Rails runs, before inserting anything.
  const problems = await checkImageFile(file)
  if (problems.length > 0) {
    message.error(`The image could not be uploaded. ${fullMessages({ image: problems }).join(' ')}`)
    return
  }

  uploadingImage.value = true
  try {
    await editor.value.insertAtCursor(UPLOADING_PLACEHOLDER)
    const { url } = await $api<ArticleImageResponse>('/article_images', {
      method: 'POST',
      body: imageUploadFormData(file),
    })
    // If the user deleted the placeholder meanwhile, the image is not inserted.
    await editor.value?.replaceText(UPLOADING_PLACEHOLDER, imageMarkdown(file.name, url))
  } catch (error) {
    await editor.value?.replaceText(UPLOADING_PLACEHOLDER, '')
    message.error(uploadErrorMessage(error))
    if (isEmailVerificationError(toApiError(error))) verification.refreshUser()
  } finally {
    uploadingImage.value = false
  }
}

// To the first field error, or the alert above the form.
async function scrollToError() {
  await nextTick()
  document
    .querySelector('.article-form .ant-form-item-has-error, .article-form-alert')
    ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

// Ant Design's modal instead of window.confirm. Resolves true to leave.
function confirmLeave(): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      title: 'Discard your changes?',
      content: 'This article has unsaved changes.',
      okText: 'Discard',
      okButtonProps: { danger: true },
      cancelText: 'Keep editing',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    })
  })
}

onBeforeRouteLeave(() => (dirty.value ? confirmLeave() : true))

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.value) return
  event.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

const cancelTo = computed(() => (props.article ? articlePath(props.article) : '/articles'))
</script>

<template>
  <a-card class="article-form">
    <a-alert
      v-if="serverErrors.form.length > 0"
      type="error"
      show-icon
      :message="serverErrors.form.join(' ')"
      class="article-form-alert"
    >
      <template v-if="needsVerification && verification.unverified" #description>
        <ResendVerificationButton label="Resend the verification email" />
      </template>
    </a-alert>

    <a-form
      :name="article ? 'edit-article' : 'new-article'"
      layout="vertical"
      :model="form"
      :rules="rules"
      scroll-to-first-error
      @finish="onSubmit"
    >
      <a-form-item label="Title" name="title" v-bind="serverErrors.itemProps('title')">
        <a-input v-model:value="form.title" size="large" :disabled="submitting" />
      </a-form-item>

      <a-form-item label="Body" name="body" v-bind="serverErrors.itemProps('body')">
        <MarkdownEditor ref="editor" v-model="form.body" :disabled="submitting" placeholder="Write your article in Markdown…">
          <template #toolbar>
            <!-- mousedown.prevent: the textarea keeps its cursor for the insert. -->
            <a-button
              type="text"
              size="small"
              class="insert-image-button"
              :loading="uploadingImage"
              :disabled="submitting"
              @mousedown.prevent
              @click="pickImage"
            >
              <template #icon><PictureOutlined /></template>
              {{ uploadingImage ? 'Uploading image…' : 'Insert image' }}
            </a-button>
          </template>
        </MarkdownEditor>
        <input
          ref="imageInput"
          type="file"
          :accept="IMAGE_ACCEPT"
          class="insert-image-input"
          tabindex="-1"
          aria-hidden="true"
          @change="onImagePicked"
        />
      </a-form-item>

      <a-form-item label="Status" name="status" :extra="statusHelp" v-bind="serverErrors.itemProps('status')">
        <a-radio-group v-model:value="form.status" button-style="solid" :disabled="submitting">
          <a-radio-button v-for="option in STATUS_OPTIONS" :key="option.value" :value="option.value">
            {{ option.label }}
          </a-radio-button>
        </a-radio-group>
      </a-form-item>

      <!-- No `name`: the file is not validated by the form's rules. -->
      <a-form-item label="Cover image" v-bind="coverItemProps">
        <CoverImageInput
          v-model:file="form.cover_image"
          v-model:remove="form.remove_cover_image"
          :current="article?.cover_image ?? null"
          :disabled="submitting"
          @invalid="coverError = $event"
        />
      </a-form-item>

      <div class="article-form-actions">
        <a-button type="primary" html-type="submit" size="large" :loading="submitting" :disabled="uploadingImage">
          {{ article ? 'Save changes' : 'Create article' }}
        </a-button>
        <LinkButton :to="cancelTo" size="large" :disabled="submitting">Cancel</LinkButton>
      </div>
    </a-form>
  </a-card>
</template>

<style scoped>
.article-form-alert {
  margin-bottom: 16px;
}
/* Opened by the Insert image button; never shown or focused itself. */
.insert-image-input {
  display: none;
}
.article-form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
