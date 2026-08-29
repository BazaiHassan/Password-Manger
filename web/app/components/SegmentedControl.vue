<template>
  <div
    class="inline-flex rounded-[var(--radius-control)] border border-subtle bg-hover p-[2px]"
    role="tablist"
  >
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      role="tab"
      :aria-selected="option.value === modelValue"
      :class="[
        'rounded-[4px] px-3 py-1 text-[13px] font-medium',
        'transition-[background-color,color] duration-[var(--duration-fast)]',
        option.value === modelValue
          ? 'bg-surface text-primary shadow-[var(--shadow-soft)]'
          : 'text-secondary hover:text-primary'
      ]"
      @click="$emit('update:modelValue', option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  modelValue: string
  options: Array<{ value: string; label: string }>
}>()
defineEmits<{ 'update:modelValue': [string] }>()
</script>
