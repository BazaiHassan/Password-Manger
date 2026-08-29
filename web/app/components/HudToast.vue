<template>
  <Teleport to="body">
    <div class="pointer-events-none fixed inset-x-0 bottom-8 z-60 flex flex-col items-center gap-2">
      <TransitionGroup name="hud">
        <div
          v-for="toast in ui.toasts"
          :key="toast.id"
          :class="[
            'pointer-events-auto flex items-center gap-2 rounded-full border border-subtle',
            'vibrancy px-4 py-2 text-[13px] shadow-[var(--shadow-raised)]',
            toast.tone === 'danger' ? 'text-bad' : 'text-primary'
          ]"
        >
          <Check v-if="toast.tone === 'success'" :size="14" class="text-ok" />
          <span>{{ $t(toast.messageKey, toast.params) }}</span>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { Check } from '@lucide/vue'

import { useUiStore } from '~/stores/ui'

const ui = useUiStore()
</script>

<style scoped>
.hud-enter-active,
.hud-leave-active {
  transition:
    opacity var(--duration-fast) ease,
    transform var(--duration-base) var(--ease-spring);
}

.hud-enter-from,
.hud-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.96);
}
</style>
