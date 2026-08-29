<template>
  <span class="flex items-center gap-2">
    <span class="secret-text break-all text-sm text-primary">
      {{ revealed ? value : '••••••••' }}
    </span>
    <button
      type="button"
      class="rounded p-1 text-tertiary hover:text-primary"
      :aria-label="revealed ? $t('common.hide') : $t('common.show')"
      @click="revealed = !revealed"
    >
      <EyeOff v-if="revealed" :size="13" />
      <Eye v-else :size="13" />
    </button>
  </span>
</template>

<script setup lang="ts">
import { Eye, EyeOff } from '@lucide/vue'

const props = defineProps<{ value: string }>()
const revealed = ref(false)
watch(() => props.value, () => (revealed.value = false))
</script>
