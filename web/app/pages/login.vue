<template>
  <main class="flex min-h-dvh items-center justify-center px-4 py-10">
    <form class="card flex w-full max-w-md flex-col gap-4 p-6" @submit.prevent="submit">
      <header class="flex flex-col gap-1">
        <h1 class="text-[19px] font-semibold text-primary">{{ $t('auth.loginTitle') }}</h1>
        <p class="text-[13px] text-tertiary">{{ $t('auth.loginSubtitle') }}</p>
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
        autocomplete="current-password"
        required
        ltr
      />

      <p v-if="error" class="text-[13px] text-bad">{{ error }}</p>
      <p v-else-if="auth.busy" class="text-[13px] text-tertiary">{{ $t('auth.deriving') }}</p>

      <BaseButton type="submit" variant="primary" :loading="auth.busy">
        {{ $t('auth.signIn') }}
      </BaseButton>

      <p class="text-center text-[13px] text-tertiary">
        {{ $t('auth.noAccount') }}
        <NuxtLink to="/register" class="text-brand">{{ $t('auth.createAccount') }}</NuxtLink>
      </p>
    </form>
  </main>
</template>

<script setup lang="ts">
import { errorMessageKey } from '~/lib/api'
import { DecryptionError } from '~/lib/crypto/cipher'
import { useAuthStore } from '~/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const { t } = useI18n()

const email = ref('')
const password = ref('')
const error = ref('')

async function submit() {
  error.value = ''
  try {
    await auth.login(email.value, password.value)
    await router.push('/vault')
  } catch (caught) {
    // A failed unwrap means the password is wrong, which is the same message
    // the server gives for a wrong auth hash. Nothing distinguishes them.
    error.value =
      caught instanceof DecryptionError
        ? t('errors.invalidCredentials')
        : t(errorMessageKey(caught))
  }
}
</script>
