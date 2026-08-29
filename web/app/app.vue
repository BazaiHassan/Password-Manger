<template>
  <div class="min-h-dvh bg-app text-primary">
    <NuxtPage />
    <HudToast />
  </div>
</template>

<script setup lang="ts">
import { useSettingsStore } from '~/stores/settings'

const settings = useSettingsStore()
const { setLocale } = useI18n()

// The inline <head> script has already put the theme on <html>; this restores
// the full preference object into the store and keeps the two in step.
settings.load()
settings.apply()

onMounted(() => {
  void setLocale(settings.locale)
  // The fade between themes is enabled only after the first paint, so a
  // reload never animates from the default palette to the chosen one.
  requestAnimationFrame(() => document.documentElement.classList.add('theme-ready'))

  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => {
    if (settings.theme === 'system') settings.apply()
  }
  media.addEventListener('change', onChange)
  onBeforeUnmount(() => media.removeEventListener('change', onChange))
})

watch(
  () => settings.locale,
  (locale) => {
    void setLocale(locale)
    settings.apply()
  }
)

useHead({
  htmlAttrs: computed(() => ({ lang: settings.locale, dir: settings.direction }))
})
</script>
