<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { message } from 'ant-design-vue'

import type { User } from '~/types'

// Edit your own profile: PATCH /api/v1/me as multipart/form-data
// (utils/profile.ts): username, email, avatar (new / remove). The API's user
// replaces the store's (auth.setUser), so the header updates too. 422 errors
// go next to their fields, including the avatar's; anything else above.
// A new email address comes back unverified (Rails emails it a link): the
// form then says so until the alert is closed.
const props = defineProps<{ user: User }>()

const auth = useAuthStore()
const { $api } = useNuxtApp()

const formRef = ref<FormInstance>()
const form = reactive({
  username: props.user.username,
  email: props.user.email,
  avatar: null as File | null,
  remove_avatar: false,
})

const FIELDS = ['username', 'email', 'avatar'] as const
const serverErrors = useServerErrors(form, FIELDS)

const rules: Record<string, Rule[]> = {
  username: [ruleFrom('Username', validateUsername)],
  email: [ruleFrom('Email', validateEmail)],
}

// The avatar's own error: the client-side check, otherwise the API's.
const avatarError = ref<string | null>(null)
const avatarItemProps = computed(() =>
  avatarError.value ? { validateStatus: 'error' as const, help: `Avatar ${avatarError.value}` } : serverErrors.itemProps('avatar'),
)

const dirty = computed(
  () =>
    form.username.trim() !== props.user.username ||
    form.email.trim().toLowerCase() !== props.user.email ||
    form.avatar !== null ||
    form.remove_avatar,
)

function resetFrom(user: User) {
  form.username = user.username
  form.email = user.email
  form.avatar = null
  form.remove_avatar = false
  avatarError.value = null
  formRef.value?.clearValidate()
}

const submitting = ref(false)
// The new address a verification link was sent to, after an email change.
const verificationSentTo = ref<string | null>(null)

async function onSubmit() {
  if (avatarError.value) return
  submitting.value = true
  serverErrors.reset()
  try {
    const user = await $api<User>('/me', {
      method: 'PATCH',
      body: profileFormData({
        username: form.username.trim(),
        email: form.email.trim(),
        avatar: form.avatar,
        remove_avatar: form.remove_avatar,
      }),
    })
    // props.user is the store's user: compare before replacing it.
    const emailChanged = user.email !== props.user.email
    auth.setUser(user)
    resetFrom(user)
    if (emailChanged) verificationSentTo.value = user.email_verified_at === null ? user.email : null
    message.success('Your profile was saved.')
  } catch (error) {
    serverErrors.set(error)
  } finally {
    submitting.value = false
  }
}

function discard() {
  resetFrom(props.user)
  serverErrors.reset()
}
</script>

<template>
  <a-alert v-if="serverErrors.form.length > 0" type="error" show-icon :message="serverErrors.form.join(' ')" class="profile-alert" />
  <a-alert
    v-if="verificationSentTo"
    type="info"
    show-icon
    closable
    class="profile-alert"
    @close="verificationSentTo = null"
  >
    <template #message>
      We sent a verification link to <strong class="profile-email">{{ verificationSentTo }}</strong>.
    </template>
    <template #description>Open it to verify your new address. Until then you can't write articles or comments.</template>
  </a-alert>

  <a-form ref="formRef" name="profile" layout="vertical" :model="form" :rules="rules" @finish="onSubmit">
    <!-- No `name`: the file is not validated by the form's rules. -->
    <a-form-item label="Avatar" v-bind="avatarItemProps">
      <AvatarInput
        v-model:file="form.avatar"
        v-model:remove="form.remove_avatar"
        :current="user.avatar"
        :name="form.username.trim() || user.username"
        :disabled="submitting"
        @invalid="avatarError = $event"
      />
    </a-form-item>

    <a-form-item
      label="Username"
      name="username"
      extra="3–30 characters: letters, digits and underscores. Your profile's address changes with it."
      v-bind="serverErrors.itemProps('username')"
    >
      <a-input v-model:value="form.username" autocomplete="username" :maxlength="USERNAME_MAX" :disabled="submitting" />
    </a-form-item>

    <a-form-item label="Email" name="email" extra="Only you can see it." v-bind="serverErrors.itemProps('email')">
      <a-input v-model:value="form.email" type="email" autocomplete="email" :disabled="submitting" />
    </a-form-item>

    <div class="profile-actions">
      <a-button type="primary" html-type="submit" :loading="submitting" :disabled="!dirty">Save changes</a-button>
      <a-button v-if="dirty" :disabled="submitting" @click="discard">Discard changes</a-button>
    </div>
  </a-form>
</template>

<style scoped>
.profile-alert {
  margin-bottom: 16px;
}
.profile-email {
  overflow-wrap: anywhere;
}
.profile-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
