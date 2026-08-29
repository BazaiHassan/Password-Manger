<template>
  <section class="mt-4">
    <header v-if="title" class="flex items-center justify-between px-2 pb-1">
      <h2 class="text-[11px] font-semibold uppercase tracking-wide text-tertiary">
        {{ title }}
      </h2>
      <button
        v-if="actionLabel"
        type="button"
        class="rounded p-0.5 text-tertiary hover:bg-hover hover:text-primary"
        :aria-label="actionLabel"
        @click="$emit('action')"
      >
        <Plus :size="13" />
      </button>
    </header>
    <ul class="flex flex-col gap-0.5">
      <slot />
    </ul>
  </section>
</template>

<script setup lang="ts">
import { Plus } from '@lucide/vue'

defineProps<{ title?: string; actionLabel?: string }>()
defineEmits<{ action: [] }>()
</script>
