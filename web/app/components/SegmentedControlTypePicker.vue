<template>
  <div class="flex flex-wrap gap-1.5">
    <button
      v-for="type in ITEM_TYPES"
      :key="type"
      type="button"
      :class="[
        'rounded-full border px-3 py-1 text-[13px] transition-colors duration-[var(--duration-fast)]',
        type === modelValue
          ? 'border-transparent bg-brand text-on-brand'
          : 'border-subtle text-secondary hover:bg-hover'
      ]"
      @click="$emit('update:modelValue', type)"
    >
      {{ $t(`types.${type}`) }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { ITEM_TYPES, type ItemType } from '~/lib/item'

defineProps<{ modelValue: ItemType }>()
defineEmits<{ 'update:modelValue': [ItemType] }>()
</script>
