<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div
        v-if="open"
        class="fixed inset-0 z-50 flex items-start justify-center"
        role="dialog"
        aria-modal="true"
        @click.self="$emit('close')"
      >
        <div class="absolute inset-0 bg-app/45 backdrop-blur-[3px]" />

        <div
          :class="[
            'sheet-panel relative mt-0 w-full max-w-2xl overflow-hidden',
            'rounded-b-[14px] border border-t-0 border-subtle bg-elevated',
            'shadow-[var(--shadow-raised)]'
          ]"
        >
          <header
            v-if="title"
            class="flex items-center justify-between border-b border-subtle px-5 py-3"
          >
            <h2 class="text-[15px] font-semibold text-primary">{{ title }}</h2>
            <button
              type="button"
              class="rounded-[var(--radius-control)] p-1 text-tertiary hover:bg-hover hover:text-primary"
              :aria-label="$t('common.close')"
              @click="$emit('close')"
            >
              <X :size="16" />
            </button>
          </header>

          <div class="max-h-[70dvh] overflow-y-auto px-5 py-4">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="border-t border-subtle px-5 py-3">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { X } from '@lucide/vue'

defineProps<{ open: boolean; title?: string }>()
defineEmits<{ close: [] }>()
</script>

<style scoped>
/* Sheets drop from the top edge of the window, the way a macOS sheet does,
   rather than fading in at the centre of the screen. */
.sheet-enter-active .sheet-panel,
.sheet-leave-active .sheet-panel {
  transition: transform var(--duration-base) var(--ease-spring);
}

.sheet-enter-active,
.sheet-leave-active {
  transition: opacity var(--duration-fast) ease;
}

/*
 * A closing sheet must not swallow clicks. Browsers pause requestAnimationFrame
 * in a hidden tab, so a sheet dismissed just before the user switches away
 * stays in the DOM until they come back; without this it would be an
 * invisible full-screen click trap for that moment.
 */
.sheet-leave-active {
  pointer-events: none;
}

.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}

.sheet-enter-from .sheet-panel,
.sheet-leave-to .sheet-panel {
  transform: translateY(-12px);
}
</style>
