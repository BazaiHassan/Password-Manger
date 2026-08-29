<template>
  <FieldRow :label="$t('item.totp')" :value="code" :ltr="true" :copyable="Boolean(code)" @copy="$emit('copy', code)">
    <div v-if="error" class="text-[13px] text-bad">{{ $t('totp.invalidSecret') }}</div>

    <div v-else class="flex items-center gap-3">
      <span class="secret-text text-lg tracking-[0.12em] text-primary">{{ formatted }}</span>

      <svg class="size-5 -rotate-90" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2" class="text-subtle" />
        <circle
          cx="10"
          cy="10"
          r="8"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          class="text-brand"
          :stroke-dasharray="circumference"
          :stroke-dashoffset="dashOffset"
        />
      </svg>

      <span class="text-[13px] text-tertiary">{{ $t('totp.expiresIn', { seconds: remaining }) }}</span>
    </div>
  </FieldRow>
</template>

<script setup lang="ts">
import {
  formatTotpCode,
  generateTotp,
  parseTotp,
  secondsRemaining,
  type TotpConfig
} from '~/lib/totp'

const props = defineProps<{ secret: string }>()
defineEmits<{ copy: [string] }>()

const config = ref<TotpConfig | null>(null)
const error = ref(false)
const code = ref('')
const remaining = ref(0)

const circumference = 2 * Math.PI * 8
const dashOffset = computed(() => {
  const period = config.value?.period ?? 30
  return circumference * (1 - remaining.value / period)
})

const formatted = computed(() => (code.value ? formatTotpCode(code.value) : ''))

function refresh() {
  if (!config.value) return
  code.value = generateTotp(config.value)
  remaining.value = secondsRemaining(config.value.period)
}

function load() {
  error.value = false
  code.value = ''
  if (!props.secret) {
    config.value = null
    return
  }
  try {
    config.value = parseTotp(props.secret)
    refresh()
  } catch {
    config.value = null
    error.value = true
  }
}

let ticker: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  load()
  ticker = setInterval(refresh, 1000)
})

onBeforeUnmount(() => {
  if (ticker) clearInterval(ticker)
})

watch(() => props.secret, load)
</script>
