<template>
  <label class="flex flex-col gap-1.5">
    <span v-if="label" class="text-[13px] font-medium text-secondary">
      {{ label }}
      <span v-if="hint" class="font-normal text-tertiary">· {{ hint }}</span>
    </span>

    <span class="relative flex items-center">
      <input
        ref="field"
        v-bind="$attrs"
        :value="modelValue"
        :type="type"
        :dir="resolvedDir"
        :class="[
          'w-full rounded-[var(--radius-control)] border border-subtle bg-surface',
          'px-2.5 py-1.5 text-sm text-primary placeholder:text-tertiary',
          'transition-[border-color,box-shadow] duration-[var(--duration-fast)]',
          'focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25',
          ltr ? 'secret-text' : 'bidi-auto',
          $slots.trailing ? 'pe-9' : ''
        ]"
        @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      />
      <span v-if="$slots.trailing" class="absolute inset-inline-end-1.5 flex items-center gap-1">
        <slot name="trailing" />
      </span>
    </span>

    <span v-if="error" class="text-[13px] text-bad">{{ error }}</span>
  </label>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue: string
    label?: string
    hint?: string
    error?: string
    type?: string
    /**
     * Forces left-to-right monospace. Set for anything read character by
     * character; it stays LTR even when the interface is in Persian.
     */
    ltr?: boolean
  }>(),
  { type: 'text', ltr: false }
)

defineEmits<{ 'update:modelValue': [string] }>()

const field = ref<HTMLInputElement>()

// User content may be Persian, English or mixed, so let the browser decide
// per value — except where the field is explicitly a secret.
const resolvedDir = computed(() => (props.ltr ? 'ltr' : 'auto'))

defineExpose({ focus: () => field.value?.focus() })
</script>
