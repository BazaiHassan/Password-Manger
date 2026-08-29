<template>
  <main class="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-5 py-8">
    <header class="flex items-center justify-between">
      <h1 class="text-[21px] font-semibold text-primary">{{ $t('settings.title') }}</h1>
      <NuxtLink to="/vault">
        <BaseButton size="sm" variant="ghost">{{ $t('common.back') }}</BaseButton>
      </NuxtLink>
    </header>

    <section class="card flex flex-col gap-4 p-5">
      <h2 class="text-[15px] font-semibold text-primary">{{ $t('settings.appearance') }}</h2>

      <div class="flex flex-col gap-2">
        <span class="text-[13px] font-medium text-secondary">{{ $t('settings.theme') }}</span>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button
            v-for="option in themeOptions"
            :key="option.id"
            type="button"
            :class="[
              'flex items-center gap-2 rounded-[var(--radius-card)] border p-2 text-start text-[13px]',
              'transition-colors duration-[var(--duration-fast)]',
              settings.theme === option.id ? 'border-brand text-primary' : 'border-subtle text-secondary hover:bg-hover'
            ]"
            @click="settings.setTheme(option.id)"
            @mouseenter="preview(option.id)"
            @mouseleave="endPreview"
          >
            <span class="flex size-6 shrink-0 overflow-hidden rounded-full border border-subtle">
              <span class="h-full w-1/2" :style="{ backgroundColor: swatch(option.id, 'bg-app') }" />
              <span class="h-full w-1/2" :style="{ backgroundColor: swatch(option.id, 'accent') }" />
            </span>
            <span class="truncate">{{ option.label }}</span>
          </button>
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <span class="text-[13px] font-medium text-secondary">{{ $t('settings.accent') }}</span>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="accent in settings.availableAccents"
            :key="accent"
            type="button"
            :aria-label="$t(`settings.accents.${accent}`)"
            :class="[
              'size-7 rounded-full border-2 transition-transform duration-[var(--duration-fast)]',
              settings.accent === accent ? 'border-primary scale-110' : 'border-transparent'
            ]"
            :style="{ backgroundColor: `var(--tag-${accent})` }"
            @click="settings.setAccent(accent)"
          />
        </div>
      </div>

      <label class="flex items-center justify-between gap-4">
        <span class="text-[13px] font-medium text-secondary">{{ $t('settings.language') }}</span>
        <SegmentedControl
          :model-value="settings.locale"
          :options="[
            { value: 'en', label: 'English' },
            { value: 'fa', label: 'فارسی' }
          ]"
          @update:model-value="(value) => settings.setLocale(value as 'en' | 'fa')"
        />
      </label>

      <label v-if="settings.locale === 'fa'" class="flex items-start justify-between gap-4">
        <span class="flex flex-col">
          <span class="text-[13px] font-medium text-secondary">{{ $t('settings.persianDigits') }}</span>
          <span class="text-[12px] text-tertiary">{{ $t('settings.persianDigitsHint') }}</span>
        </span>
        <ToggleSwitch
          :model-value="settings.persianDigits"
          @update:model-value="(value) => { settings.persianDigits = value; settings.persist() }"
        />
      </label>
    </section>

    <section class="card flex flex-col gap-4 p-5">
      <h2 class="text-[15px] font-semibold text-primary">{{ $t('settings.security') }}</h2>

      <label class="flex items-center justify-between gap-4">
        <span class="text-[13px] font-medium text-secondary">{{ $t('settings.autoLock') }}</span>
        <select
          :value="String(settings.autoLockMinutes)"
          class="rounded-[var(--radius-control)] border border-subtle bg-surface px-2.5 py-1.5 text-sm text-primary"
          @change="setAutoLock(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="minutes in [1, 5, 15, 30, 60]" :key="minutes" :value="minutes">
            {{ $t('settings.autoLockMinutes', { count: digits(minutes) }) }}
          </option>
        </select>
      </label>

      <label class="flex items-center justify-between gap-4">
        <span class="text-[13px] font-medium text-secondary">{{ $t('settings.autoLockOnBlur') }}</span>
        <ToggleSwitch
          :model-value="settings.lockOnBlur"
          @update:model-value="(value) => { settings.lockOnBlur = value; settings.persist() }"
        />
      </label>

      <label class="flex items-center justify-between gap-4">
        <span class="text-[13px] font-medium text-secondary">{{ $t('settings.clipboardClear') }}</span>
        <select
          :value="String(settings.clipboardSeconds)"
          class="rounded-[var(--radius-control)] border border-subtle bg-surface px-2.5 py-1.5 text-sm text-primary"
          @change="setClipboard(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="seconds in [10, 30, 60, 0]" :key="seconds" :value="seconds">
            {{ seconds === 0 ? $t('common.never') : $t('settings.clipboardSeconds', { count: digits(seconds) }) }}
          </option>
        </select>
      </label>
    </section>

    <section class="card flex flex-col gap-4 p-5">
      <h2 class="text-[15px] font-semibold text-primary">{{ $t('settings.account') }}</h2>
      <p class="text-[13px] text-tertiary">{{ auth.email }}</p>

      <form class="flex flex-col gap-3" @submit.prevent="changePassword">
        <h3 class="text-[13px] font-medium text-secondary">{{ $t('auth.changePassword') }}</h3>
        <BaseInput v-model="currentPassword" :label="$t('auth.currentPassword')" type="password" ltr required />
        <BaseInput v-model="newPassword" :label="$t('auth.newPassword')" type="password" ltr required />
        <PasswordStrengthMeter :password="newPassword" />
        <BaseInput
          v-model="confirmPassword"
          :label="$t('auth.confirmMasterPassword')"
          type="password"
          ltr
          required
          :error="confirmPassword && confirmPassword !== newPassword ? $t('auth.mismatch') : ''"
        />
        <p v-if="passwordMessage" :class="passwordError ? 'text-[13px] text-bad' : 'text-[13px] text-ok'">
          {{ passwordMessage }}
        </p>
        <BaseButton type="submit" :loading="auth.busy" :disabled="!canChangePassword">
          {{ $t('auth.changePassword') }}
        </BaseButton>
      </form>

      <div class="flex flex-wrap gap-2 border-t border-subtle pt-4">
        <BaseButton size="sm" variant="ghost" @click="signOut">{{ $t('auth.signOut') }}</BaseButton>
      </div>
    </section>

    <section class="card flex flex-col gap-4 p-5">
      <h2 class="text-[15px] font-semibold text-primary">{{ $t('transfer.title') }}</h2>

      <div class="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          class="flex flex-1 items-start gap-3 rounded-[var(--radius-card)] border border-subtle p-3 text-start transition-colors duration-[var(--duration-fast)] hover:bg-hover"
          @click="ui.importOpen = true"
        >
          <Upload :size="18" class="mt-0.5 shrink-0 text-brand" />
          <span>
            <span class="block text-sm font-medium text-primary">{{ $t('transfer.importTitle') }}</span>
            <span class="block text-[13px] text-tertiary">{{ $t('transfer.importHint') }}</span>
          </span>
        </button>

        <button
          type="button"
          class="flex flex-1 items-start gap-3 rounded-[var(--radius-card)] border border-subtle p-3 text-start transition-colors duration-[var(--duration-fast)] hover:bg-hover"
          @click="ui.exportOpen = true"
        >
          <Download :size="18" class="mt-0.5 shrink-0 text-brand" />
          <span>
            <span class="block text-sm font-medium text-primary">{{ $t('transfer.exportTitle') }}</span>
            <span class="block text-[13px] text-tertiary">{{ $t('transfer.exportEncryptedHint') }}</span>
          </span>
        </button>
      </div>
    </section>

    <section class="card flex flex-col gap-2 p-5">
      <h2 class="text-[15px] font-semibold text-primary">{{ $t('settings.about') }}</h2>
      <p class="text-[13px] text-tertiary">{{ $t('settings.aboutText') }}</p>
    </section>

    <ImportSheet />
    <ExportSheet />
  </main>
</template>

<script setup lang="ts">
import { Download, Upload } from '@lucide/vue'

import { errorMessageKey } from '~/lib/api'
import { DecryptionError } from '~/lib/crypto/cipher'
import { MINIMUM_MASTER_SCORE, scorePassword } from '~/lib/strength'
import { useAuthStore } from '~/stores/auth'
import { useSettingsStore } from '~/stores/settings'
import { useUiStore } from '~/stores/ui'
import THEME_TOKENS from '~/lib/theme-swatches.generated'

const settings = useSettingsStore()
const auth = useAuthStore()
const ui = useUiStore()
const router = useRouter()
const { t } = useI18n()
const { digits } = useFormat()

const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const passwordMessage = ref('')
const passwordError = ref(false)

const themeOptions = computed(() => [
  { id: 'system', label: t('settings.themeSystem') },
  ...settings.availableThemes.map((theme) => ({
    id: theme.id,
    label: theme.name[settings.locale]
  }))
])

/** Swatch colours come from the theme data, never from a literal here. */
function swatch(themeId: string, token: string): string {
  if (themeId === 'system') return `var(--color-${token})`
  return THEME_TOKENS[themeId]?.[token] ?? `var(--color-${token})`
}

let previousTheme: string | null = null

function preview(themeId: string) {
  if (settings.theme === themeId) return
  previousTheme ??= settings.theme
  document.documentElement.setAttribute('data-theme', themeId)
}

function endPreview() {
  if (previousTheme === null) return
  document.documentElement.setAttribute('data-theme', previousTheme)
  previousTheme = null
}

function setAutoLock(value: string) {
  settings.autoLockMinutes = Number(value)
  settings.persist()
}

function setClipboard(value: string) {
  settings.clipboardSeconds = Number(value)
  settings.persist()
}

const canChangePassword = computed(
  () =>
    currentPassword.value.length > 0 &&
    newPassword.value.length > 0 &&
    newPassword.value === confirmPassword.value &&
    !auth.busy
)

async function changePassword() {
  passwordMessage.value = ''
  passwordError.value = false

  if (scorePassword(newPassword.value).score < MINIMUM_MASTER_SCORE) {
    passwordError.value = true
    passwordMessage.value = t('auth.tooWeak')
    return
  }

  try {
    await auth.changeMasterPassword(currentPassword.value, newPassword.value)
    passwordMessage.value = t('auth.passwordChanged')
    currentPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
  } catch (caught) {
    passwordError.value = true
    passwordMessage.value =
      caught instanceof DecryptionError
        ? t('errors.invalidCredentials')
        : t(errorMessageKey(caught))
  }
}

async function signOut() {
  await auth.logout()
  await router.push('/login')
}

onBeforeUnmount(endPreview)
</script>
