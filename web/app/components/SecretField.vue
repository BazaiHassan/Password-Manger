<template>
  <FieldRow :label="label" :value="value" :ltr="true" :copyable="Boolean(value)" @copy="$emit('copy')">
    <p class="secret-text break-all text-sm text-primary">
      {{ revealed ? value : masked }}
    </p>

    <template #actions>
      <button
        v-if="value"
        type="button"
        class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
        :aria-label="revealed ? $t('common.hide') : $t('common.show')"
        @click="revealed = !revealed"
      >
        <EyeOff v-if="revealed" :size="14" />
        <Eye v-else :size="14" />
      </button>
    </template>
  </FieldRow>
</template>

<script setup lang="ts">
import { Eye, EyeOff } from '@lucide/vue'

const props = defineProps<{ label: string; value: string }>()
defineEmits<{ copy: [] }>()

const revealed = ref(false)

// A fixed-width mask rather than one dot per character: the length of a
// password is itself information worth not showing over someone's shoulder.
const masked = computed(() => (props.value ? '••••••••••••' : ''))

// Re-hide whenever the shown value changes, so switching items never leaves
// the next item's secret on screen.
watch(() => props.value, () => (revealed.value = false))
</script>
