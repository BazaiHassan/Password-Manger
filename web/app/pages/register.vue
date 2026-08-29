<template>
  <main class="flex min-h-dvh items-center justify-center px-4 py-10">
    <form class="card flex w-full max-w-md flex-col gap-4 p-6" @submit.prevent="submit">
      <header class="flex flex-col gap-1">
        <h1 class="text-[19px] font-semibold text-primary">{{ $t('auth.registerTitle') }}</h1>
        <p class="text-[13px] text-tertiary">{{ $t('auth.registerSubtitle') }}</p>
      </header>

      <BaseInput
        v-model="email"
        :label="$t('auth.email')"
        type="email"
        autocomplete="username"
        required
        ltr
      />

      <BaseInput
        v-model="password"
        :label="$t('auth.masterPassword')"
        type="password"
        autocomplete="new-password"
        required
        ltr
      />
      <PasswordStrengthMeter :password="password" :user-inputs="[email]" />

      <BaseInput
        v-model="confirmation"
        :label="$t('auth.confirmMasterPassword')"
        type="password"
        autocomplete="new-password"
        required
        ltr
        :error="confirmation && confirmation !== password ? $t('auth.mismatch') : ''"
      />

      <p class="rounded-[var(--radius-card)] border border-bad/50 bg-bad/8 p-3 text-[13px] text-secondary">
        {{ $t('auth.irreversibleWarning') }}
      </p>

      <label class="flex items-start gap-2 text-[13px] text-secondary">
        <input v-model="acknowledged" type="checkbox" class="mt-0.5 accent-[var(--color-accent)]" required />
        <span>{{ $t('auth.acknowledgeWarning') }}</span>
      </label>

      <p v-if="error" class="text-[13px] text-bad">{{ error }}</p>
      <p v-if="auth.busy" class="text-[13px] text-tertiary">{{ $t('auth.deriving') }}</p>

      <BaseButton type="submit" variant="primary" :loading="auth.busy" :disabled="!canSubmit">
        {{ $t('auth.createAccount') }}
      </BaseButton>

      <p class="text-center text-[13px] text-tertiary">
        {{ $t('auth.haveAccount') }}
        <NuxtLink to="/login" class="text-brand">{{ $t('auth.signIn') }}</NuxtLink>
      </p>
    </form>
  </main>
</template>

<script setup lang="ts">
import { errorMessageKey } from '~/lib/api'
import { MINIMUM_MASTER_SCORE, scorePassword } from '~/lib/strength'
import { useAuthStore } from '~/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const { t } = useI18n()

const email = ref('')
const password = ref('')
const confirmation = ref('')
const acknowledged = ref(false)
const error = ref('')

const strongEnough = computed(
  () => scorePassword(password.value, [email.value]).score >= MINIMUM_MASTER_SCORE
)

const canSubmit = computed(
  () =>
    Boolean(email.value) &&
    password.value.length > 0 &&
    password.value === confirmation.value &&
    acknowledged.value &&
    !auth.busy
)

async function submit() {
  error.value = ''
  if (!strongEnough.value) {
    error.value = t('auth.tooWeak')
    return
  }
  try {
    await auth.register(email.value, password.value)
    await router.push('/vault')
  } catch (caught) {
    error.value = t(errorMessageKey(caught))
  }
}
</script>
