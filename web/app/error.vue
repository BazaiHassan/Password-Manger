<template>
  <main class="flex min-h-dvh flex-col items-center justify-center gap-4 bg-app px-6 text-center">
    <p class="secret-text text-[40px] font-semibold text-tertiary">{{ error?.statusCode }}</p>
    <h1 class="text-[17px] font-semibold text-primary">{{ $t('errors.generic') }}</h1>
    <BaseButton variant="primary" @click="handleError">{{ $t('common.back') }}</BaseButton>
  </main>
</template>

<script setup lang="ts">
import type { NuxtError } from '#app'

defineProps<{ error?: NuxtError }>()

// The stock Nuxt error page links out to nuxt.com and vuejs.org. This app is
// offline by design, so it ships its own page with no outbound links at all.
function handleError() {
  void clearError({ redirect: '/' })
}
</script>
