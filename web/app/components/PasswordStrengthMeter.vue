<template>
  <div class="flex flex-col gap-1">
    <div class="flex h-1 gap-1" role="presentation">
      <span
        v-for="step in 4"
        :key="step"
        :class="[
          'h-full flex-1 rounded-full transition-colors duration-[var(--duration-fast)]',
          step <= score ? toneClass : 'bg-hover'
        ]"
      />
    </div>
    <p class="text-[13px]" :class="score >= 3 ? 'text-ok' : score >= 2 ? 'text-warn' : 'text-bad'">
      {{ $t(`auth.strengthLevels.${score}`) }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { scorePassword } from '~/lib/strength'

const props = withDefaults(
  defineProps<{ password: string; userInputs?: string[] }>(),
  { userInputs: () => [] }
)

const score = computed(() => scorePassword(props.password, props.userInputs).score)

const toneClass = computed(() => {
  if (score.value >= 3) return 'bg-ok'
  if (score.value >= 2) return 'bg-warn'
  return 'bg-bad'
})

defineExpose({ score })
</script>
