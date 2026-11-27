<script setup lang="ts">
import { WAKING_UP_MESSAGE } from '#shared/utils/api-unavailable'

// Shown instead of a page's content when Rails didn't answer (502/503/504,
// see isUnavailableStatus): on Render's free plan the API sleeps after 15
// minutes without visitors and takes about a minute to wake.
//
// Retries by itself after a countdown, or at once with the button. The
// countdown starts after hydration (the server renders the panel without it,
// so SSR and client match), pauses while `retrying`, and stops after
// MAX_AUTO_RETRIES automatic attempts in case the API is really down.
//
// While the instance spins up, Render answers at once with its loading page
// (the proxy turns it into a 503), so each attempt is quick: 12 attempts 10 s
// apart cover about 2 minutes, enough for a wake-up (~40-60 s observed).
const props = withDefaults(defineProps<{ retrying?: boolean }>(), { retrying: false })
const emit = defineEmits<{ retry: [] }>()

const COUNTDOWN_SECONDS = 10
const MAX_AUTO_RETRIES = 12

// Shared by every instance in this tab: the panel is re-mounted when a retry
// shows a skeleton in between, which must not reset the count.
const autoRetries = useState('server-waking-auto-retries', () => 0)
const secondsLeft = ref<number | null>(null)
let timer: ReturnType<typeof setInterval> | undefined

function stopCountdown() {
  if (timer) clearInterval(timer)
  timer = undefined
  secondsLeft.value = null
}

function startCountdown() {
  stopCountdown()
  if (autoRetries.value >= MAX_AUTO_RETRIES) return
  secondsLeft.value = COUNTDOWN_SECONDS
  timer = setInterval(() => {
    secondsLeft.value = (secondsLeft.value ?? 1) - 1
    if (secondsLeft.value > 0) return
    stopCountdown()
    autoRetries.value++
    emit('retry')
  }, 1000)
}

function retryNow() {
  autoRetries.value = 0
  stopCountdown()
  emit('retry')
}

onMounted(() => {
  if (!props.retrying) startCountdown()
})
watch(
  () => props.retrying,
  (retrying) => (retrying ? stopCountdown() : startCountdown()),
)
onBeforeUnmount(stopCountdown)
</script>

<template>
  <a-result status="info" :title="WAKING_UP_MESSAGE" class="server-waking">
    <template #subTitle>
      <p>The blog's API sleeps after a while without visitors and takes up to a minute to start.</p>
      <p aria-live="polite">
        <template v-if="retrying">Retrying…</template>
        <template v-else-if="secondsLeft !== null">Retrying automatically in {{ secondsLeft }} s.</template>
      </p>
    </template>
    <template #extra>
      <a-button type="primary" :loading="retrying" @click="retryNow">Retry now</a-button>
    </template>
  </a-result>
</template>

<style scoped>
.server-waking p {
  margin: 0;
}
</style>
