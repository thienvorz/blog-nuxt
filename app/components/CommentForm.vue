<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'

// The textarea form of comments: a new comment, a reply, an edit. Plain text.
// - The text is a v-model ("body"), so the parent keeps a draft when the form
//   moves (another Reply) or closes.
// - `submit` gets the trimmed text. It resolves when the comment was saved
//   (the form is reset), resolves false when the parent handled a failure
//   itself (message + refetch: the text stays), and throws otherwise: 422
//   errors for "body" go under the field, any other error above the form.
// - Rendered for logged-in users only (client side), so its ids never hydrate.
const props = withDefaults(
  defineProps<{
    // a-form name: field ids are "<name>_body", so it must be unique on the page.
    name: string
    submitLabel: string
    placeholder: string
    // The textarea's aria-label (there is no visible label).
    label: string
    submit: (body: string) => Promise<boolean | void>
    // Shows a Cancel button (emits "cancel").
    cancelable?: boolean
    autofocus?: boolean
    minRows?: number
  }>(),
  { cancelable: false, autofocus: false, minRows: 2 },
)
const emit = defineEmits<{ cancel: [] }>()
const body = defineModel<string>('body', { required: true })

// reactive() unwraps the model ref: form.body reads and writes the v-model.
const form = reactive({ body })
const serverErrors = useServerErrors(form, ['body'] as const)
const rules: Record<string, Rule[]> = { body: [ruleFrom('Comment', validateCommentBody)] }

const formRef = ref<FormInstance>()
const textareaRef = ref<{ focus: () => void }>()
const sending = ref(false)
const canSend = computed(() => body.value.trim() !== '')

onMounted(() => {
  if (props.autofocus) textareaRef.value?.focus()
})

async function onFinish() {
  sending.value = true
  serverErrors.reset()
  try {
    const saved = await props.submit(body.value.trim())
    if (saved !== false) {
      body.value = ''
      formRef.value?.clearValidate()
    }
  } catch (error) {
    serverErrors.set(error)
  } finally {
    sending.value = false
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.cancelable && !sending.value) emit('cancel')
}
</script>

<template>
  <a-form ref="formRef" :name="name" layout="vertical" :model="form" :rules="rules" class="comment-form" @finish="onFinish">
    <a-alert
      v-if="serverErrors.form.length > 0"
      type="error"
      show-icon
      :message="serverErrors.form.join(' ')"
      class="comment-form-alert"
    />
    <a-form-item name="body" class="comment-form-item" v-bind="serverErrors.itemProps('body')">
      <a-textarea
        ref="textareaRef"
        v-model:value="body"
        :auto-size="{ minRows, maxRows: 10 }"
        :placeholder="placeholder"
        :aria-label="label"
        :disabled="sending"
        @keydown="onKeydown"
      />
    </a-form-item>
    <div class="comment-form-actions">
      <a-button v-if="cancelable" :disabled="sending" @click="emit('cancel')">Cancel</a-button>
      <a-button type="primary" html-type="submit" :loading="sending" :disabled="!canSend">{{ submitLabel }}</a-button>
    </div>
  </a-form>
</template>

<style scoped>
.comment-form {
  flex: 1;
  min-width: 0;
}
.comment-form-alert {
  margin-bottom: 8px;
}
.comment-form-item {
  margin-bottom: 8px;
}
.comment-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
