<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-55"
      @click="$emit('close')"
      @contextmenu.prevent="$emit('close')"
    >
      <ul
        class="absolute min-w-48 rounded-[10px] border border-subtle vibrancy py-1 shadow-[var(--shadow-raised)]"
        :style="{ insetInlineStart: `${x}px`, top: `${y}px` }"
        @click.stop
      >
        <li v-for="entry in entries" :key="entry.id">
          <button
            type="button"
            :class="[
              'flex w-full items-center gap-2.5 px-3 py-1.5 text-start text-[13px]',
              entry.tone === 'danger' ? 'text-bad' : 'text-primary',
              'hover:bg-brand hover:text-on-brand'
            ]"
            @click="run(entry)"
          >
            <component :is="entry.icon" v-if="entry.icon" :size="14" />
            <span>{{ entry.label }}</span>
          </button>
        </li>
      </ul>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { Component } from 'vue'

export interface ContextMenuEntry {
  id: string
  label: string
  icon?: Component
  tone?: 'default' | 'danger'
  run: () => void
}

defineProps<{ open: boolean; x: number; y: number; entries: ContextMenuEntry[] }>()
const emit = defineEmits<{ close: [] }>()

function run(entry: ContextMenuEntry) {
  entry.run()
  emit('close')
}
</script>
