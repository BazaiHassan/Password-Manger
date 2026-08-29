<template>
  <Teleport to="body">
    <Transition name="hud">
      <div
        v-if="ui.lockWarningSeconds !== null"
        class="fixed inset-inline-end-5 top-5 z-60 flex items-center gap-3 rounded-[10px] border border-subtle vibrancy px-4 py-3 shadow-[var(--shadow-raised)]"
        role="alert"
      >
        <TimerReset :size="16" class="text-warn" />
        <div>
          <p class="text-[13px] font-medium text-primary">{{ $t('lock.warningTitle') }}</p>
          <p class="text-[13px] text-tertiary">
            {{ $t('lock.warningBody', { seconds: digits(ui.lockWarningSeconds) }) }}
          </p>
        </div>
      </div>
    </Transition>

    <Transition name="hud">
      <div
        v-if="clipboard.secondsLeft.value !== null"
        class="fixed inset-inline-start-5 bottom-5 z-60 flex items-center gap-2 rounded-full border border-subtle vibrancy px-3 py-1.5 text-[12px] text-secondary"
      >
        <ClipboardX :size="13" />
        <span>{{ $t('settings.clipboardSeconds', { count: digits(clipboard.secondsLeft.value) }) }}</span>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ClipboardX, TimerReset } from '@lucide/vue'

import { useUiStore } from '~/stores/ui'

const ui = useUiStore()
const clipboard = useSecretClipboard()
const { digits } = useFormat()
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
  transform: translateY(-6px);
}
</style>
