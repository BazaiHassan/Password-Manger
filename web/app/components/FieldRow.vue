<template>
  <div class="group flex items-start gap-3 border-b border-subtle px-4 py-2.5 last:border-b-0">
    <span class="w-28 shrink-0 pt-0.5 text-[13px] text-tertiary">{{ label }}</span>

    <div class="min-w-0 flex-1">
      <slot>
        <p :class="['break-words text-sm text-primary', ltr ? 'secret-text' : 'bidi-auto']">
          {{ displayValue }}
        </p>
      </slot>
    </div>

    <div class="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
      <slot name="actions" />
      <button
        v-if="copyable && value"
        type="button"
        class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
        :aria-label="$t('common.copy')"
        @click="$emit('copy')"
      >
        <Copy :size="14" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Copy } from '@lucide/vue'

const props = withDefaults(
  defineProps<{
    label: string
    value?: string
    ltr?: boolean
    copyable?: boolean
  }>(),
  { value: '', ltr: false, copyable: true }
)

defineEmits<{ copy: [] }>()

const displayValue = computed(() => props.value)
</script>
