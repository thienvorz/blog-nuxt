import type { Rule } from 'ant-design-vue/es/form'

// API errors for an Ant Design form. 422 messages for the form's fields go
// next to those fields (a-form-item :validate-status / :help); "base" and any
// other error (wrong login, 403, 429 with its wait, network) go above the
// form. A field's server error disappears as soon as its value changes.
//
//   const serverErrors = useServerErrors(form, ['email', 'password'])
//   try { ... } catch (e) { serverErrors.set(e) }
//   <a-form-item name="email" v-bind="serverErrors.itemProps('email')">
export function useServerErrors<F extends string>(model: Record<F, unknown>, fieldNames: readonly F[]) {
  const fields = ref<{ [field: string]: string }>({})
  const form = ref<string[]>([])

  for (const name of fieldNames) {
    watch(
      () => model[name],
      () => {
        if (fields.value[name]) {
          const { [name]: _removed, ...rest } = fields.value
          fields.value = rest
        }
      },
    )
  }

  function set(error: unknown) {
    const apiError = toApiError(error)
    // Rate limited: the wait (from Retry-After) instead of Rails' base text.
    if (apiError.status === 429) {
      fields.value = {}
      form.value = [apiError.message]
      return
    }
    const split = formErrors(apiError.errors, fieldNames)
    fields.value = split.fields
    form.value = split.form.length > 0 || Object.keys(split.fields).length > 0 ? split.form : [apiError.message]
  }

  function reset() {
    fields.value = {}
    form.value = []
  }

  // Bound on a-form-item. Without a server error the props are undefined, so
  // the item shows its own rule messages.
  function itemProps(name: F) {
    const message = fields.value[name]
    return message ? { validateStatus: 'error' as const, help: message } : {}
  }

  return reactive({ fields, form, set, reset, itemProps })
}

// An Ant Design form rule from a utils/auth-rules.ts validator. Messages read
// like the API's full messages: "<Label> <message>".
export function ruleFrom(label: string, validate: (value: string) => string | null): Rule {
  return {
    trigger: 'blur',
    validator: (_rule, value) => {
      const message = validate(typeof value === 'string' ? value : '')
      return message ? Promise.reject(`${label} ${message}`) : Promise.resolve()
    },
  }
}
