<template>
  <dl class="flex flex-col gap-1">
    <div
      v-for="row in rows"
      :key="row.keys"
      class="flex items-center justify-between border-b border-subtle py-2 last:border-b-0"
    >
      <dt class="text-[13px] text-secondary">{{ row.label }}</dt>
      <dd class="secret-text text-[13px] text-primary">{{ row.keys }}</dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
const { t } = useI18n()

const isMac =
  typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
const modifier = isMac ? '⌘' : 'Ctrl'

const rows = computed(() => [
  { label: t('shortcuts.palette'), keys: `${modifier} K` },
  { label: t('shortcuts.search'), keys: `${modifier} F` },
  { label: t('shortcuts.newItem'), keys: `${modifier} N` },
  { label: t('shortcuts.lock'), keys: `${modifier} L` },
  { label: t('shortcuts.copyPassword'), keys: `${modifier} C` },
  { label: t('shortcuts.copyUsername'), keys: `${modifier} ⇧ C` },
  { label: t('shortcuts.settings'), keys: `${modifier} ,` },
  { label: t('shortcuts.navigate'), keys: '↑ ↓' },
  { label: t('shortcuts.escape'), keys: 'Esc' }
])
</script>
