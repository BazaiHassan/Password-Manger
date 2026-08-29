<template>
  <div class="flex flex-col gap-4">
    <div class="card flex items-center justify-between gap-3 p-3">
      <p class="secret-text min-w-0 flex-1 break-all text-[15px] text-primary">{{ generated }}</p>
      <div class="flex shrink-0 gap-1">
        <BaseButton size="sm" variant="ghost" :aria-label="$t('generator.regenerate')" @click="regenerate">
          <RefreshCw :size="14" />
        </BaseButton>
        <BaseButton size="sm" variant="ghost" :aria-label="$t('common.copy')" @click="copyGenerated">
          <Copy :size="14" />
        </BaseButton>
      </div>
    </div>

    <p class="text-[13px] text-tertiary">{{ entropyLabel }}</p>

    <SegmentedControl
      :model-value="mode"
      :options="[
        { value: 'password', label: $t('generator.modePassword') },
        { value: 'passphrase', label: $t('generator.modePassphrase') }
      ]"
      @update:model-value="(value) => (mode = value as 'password' | 'passphrase')"
    />

    <div v-if="mode === 'password'" class="flex flex-col gap-3">
      <label class="flex items-center justify-between gap-4 text-sm text-secondary">
        <span>{{ $t('generator.length') }}</span>
        <span class="flex items-center gap-3">
          <input
            v-model.number="passwordOptions.length"
            type="range"
            min="8"
            max="64"
            class="w-48 accent-[var(--color-accent)]"
          />
          <span class="secret-text w-8 text-end text-primary">{{ passwordOptions.length }}</span>
        </span>
      </label>

      <label
        v-for="toggle in passwordToggles"
        :key="toggle.key"
        class="flex items-center justify-between gap-4 text-sm text-secondary"
      >
        <span>{{ toggle.label }}</span>
        <ToggleSwitch
          :model-value="passwordOptions[toggle.key]"
          @update:model-value="(value) => (passwordOptions[toggle.key] = value)"
        />
      </label>

      <p v-if="alphabetEmpty" class="text-[13px] text-bad">{{ $t('generator.noCharsets') }}</p>
    </div>

    <div v-else class="flex flex-col gap-3">
      <label class="flex items-center justify-between gap-4 text-sm text-secondary">
        <span>{{ $t('generator.words') }}</span>
        <span class="flex items-center gap-3">
          <input
            v-model.number="passphraseOptions.words"
            type="range"
            min="3"
            max="12"
            class="w-48 accent-[var(--color-accent)]"
          />
          <span class="secret-text w-8 text-end text-primary">{{ passphraseOptions.words }}</span>
        </span>
      </label>

      <label class="flex items-center justify-between gap-4 text-sm text-secondary">
        <span>{{ $t('generator.wordlist') }}</span>
        <SegmentedControl
          :model-value="passphraseOptions.wordlist"
          :options="[
            { value: 'en', label: $t('generator.wordlistEn') },
            { value: 'fa', label: $t('generator.wordlistFa') }
          ]"
          @update:model-value="(value) => (passphraseOptions.wordlist = value as 'en' | 'fa')"
        />
      </label>

      <label class="flex items-center justify-between gap-4 text-sm text-secondary">
        <span>{{ $t('generator.separator') }}</span>
        <input
          v-model="passphraseOptions.separator"
          maxlength="3"
          class="secret-text w-16 rounded-[var(--radius-control)] border border-subtle bg-surface px-2 py-1 text-center text-sm text-primary"
        />
      </label>

      <label class="flex items-center justify-between gap-4 text-sm text-secondary">
        <span>{{ $t('generator.includeNumber') }}</span>
        <ToggleSwitch v-model="passphraseOptions.includeNumber" />
      </label>
    </div>

    <div v-if="history.length > 1" class="flex flex-col gap-1.5">
      <p class="text-[13px] font-medium text-secondary">{{ $t('generator.history') }}</p>
      <ul class="flex flex-col gap-1">
        <li
          v-for="(entry, index) in history.slice(1, 6)"
          :key="index"
          class="secret-text truncate text-[13px] text-tertiary"
        >
          {{ entry }}
        </li>
      </ul>
    </div>

    <BaseButton v-if="showUseButton" variant="primary" @click="$emit('use', generated)">
      {{ $t('generator.use') }}
    </BaseButton>
  </div>
</template>

<script setup lang="ts">
import { Copy, RefreshCw } from '@lucide/vue'

import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PASSWORD_OPTIONS,
  buildAlphabet,
  generatePassphrase,
  generatePassword,
  passphraseEntropyBits,
  passwordEntropyBits
} from '~/lib/generator'

withDefaults(defineProps<{ showUseButton?: boolean }>(), { showUseButton: false })
defineEmits<{ use: [string] }>()

const { copy } = useSecretClipboard()
const { t } = useI18n()
const { digits } = useFormat()

const mode = ref<'password' | 'passphrase'>('password')
const passwordOptions = reactive({ ...DEFAULT_PASSWORD_OPTIONS })
const passphraseOptions = reactive({ ...DEFAULT_PASSPHRASE_OPTIONS })

const generated = ref('')
/** Kept for this session only, in memory, never written anywhere. */
const history = ref<string[]>([])

const passwordToggles = computed(() => [
  { key: 'uppercase' as const, label: t('generator.uppercase') },
  { key: 'lowercase' as const, label: t('generator.lowercase') },
  { key: 'digits' as const, label: t('generator.digits') },
  { key: 'symbols' as const, label: t('generator.symbols') },
  { key: 'avoidAmbiguous' as const, label: t('generator.avoidAmbiguous') }
])

const alphabetEmpty = computed(() => buildAlphabet(passwordOptions).length === 0)

const entropyBits = computed(() =>
  mode.value === 'password'
    ? passwordEntropyBits(passwordOptions)
    : passphraseEntropyBits(passphraseOptions)
)

const entropyLabel = computed(() => `${digits(Math.round(entropyBits.value))} bits`)

function regenerate() {
  try {
    generated.value =
      mode.value === 'password'
        ? generatePassword(passwordOptions)
        : generatePassphrase(passphraseOptions)
    history.value.unshift(generated.value)
    history.value = history.value.slice(0, 20)
  } catch {
    generated.value = ''
  }
}

async function copyGenerated() {
  await copy(generated.value, t('item.password'))
}

onMounted(regenerate)
watch([mode, passwordOptions, passphraseOptions], regenerate, { deep: true })
</script>
