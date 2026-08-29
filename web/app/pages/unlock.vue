<template>
  <main class="flex min-h-dvh items-center justify-center px-4 py-10">
    <form class="card flex w-full max-w-sm flex-col gap-4 p-6" @submit.prevent="submit">
      <header class="flex flex-col items-center gap-2 text-center">
        <span class="rounded-full bg-hover p-3 text-tertiary"><Lock :size="20" /></span>
        <h1 class="text-[17px] font-semibold text-primary">{{ $t('auth.unlockTitle') }}</h1>
        <p class="text-[13px] text-tertiary">{{ auth.email }}</p>
      </header>

      <BaseInput
        v-model="password"
        :label="$t('auth.masterPassword')"
        type="password"
        autocomplete="current-password"
        required
        ltr
        autofocus
      />

      <p v-if="error" class="text-[13px] text-bad">{{ error }}</p>
      <p v-else-if="auth.busy" class="text-[13px] text-tertiary">{{ $t('auth.deriving') }}</p>

      <BaseButton type="submit" variant="primary" :loading="auth.busy">
        {{ $t('auth.unlock') }}
      </BaseButton>

      <BaseButton variant="ghost" size="sm" @click="signOut">{{ $t('auth.signOut') }}</BaseButton>
    </form>
  </main>
</template>

<script setup lang="ts">
import { Lock } from '@lucide/vue'

import { useAuthStore } from '~/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const { t } = useI18n()

const password = ref('')
const error = ref('')

onMounted(async () => {
  if (!auth.signedIn && !(await auth.restore())) await router.replace('/login')
})

async function submit() {
  error.value = ''
  try {
    await auth.unlock(password.value)
    password.value = ''
    await router.push('/vault')
  } catch {
    error.value = t('errors.invalidCredentials')
  }
}

async function signOut() {
  await auth.logout()
  await router.push('/login')
}
</script>
