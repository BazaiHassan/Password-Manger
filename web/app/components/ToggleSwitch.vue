<template>
  <button
    type="button"
    role="switch"
    :aria-checked="modelValue"
    :class="[
      'relative h-[22px] w-[38px] shrink-0 rounded-full border border-subtle',
      'transition-colors duration-[var(--duration-fast)] ease-[var(--ease-spring)]',
      modelValue ? 'bg-brand' : 'bg-hover'
    ]"
    @click="$emit('update:modelValue', !modelValue)"
  >
    <span
      :class="[
        'absolute top-[2px] size-[16px] rounded-full bg-surface shadow-[var(--shadow-soft)]',
        'transition-[inset-inline-start] duration-[var(--duration-fast)] ease-[var(--ease-spring)]',
        modelValue ? 'inset-inline-start-[18px]' : 'inset-inline-start-[2px]'
      ]"
    />
  </button>
</template>

<script setup lang="ts">
defineProps<{ modelValue: boolean }>()
defineEmits<{ 'update:modelValue': [boolean] }>()
</script>
