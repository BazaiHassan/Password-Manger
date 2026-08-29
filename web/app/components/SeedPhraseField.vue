<template>
  <div class="border-b border-subtle px-4 py-2.5 last:border-b-0">
    <div class="flex items-start gap-3">
      <span class="w-28 shrink-0 pt-0.5 text-[13px] text-tertiary">{{ $t('item.seedPhrase') }}</span>

      <div class="min-w-0 flex-1">
        <template v-if="stage === 'revealed'">
          <ol class="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
            <li
              v-for="(word, index) in words"
              :key="index"
              class="secret-text text-sm text-primary"
            >
              <span class="me-1.5 text-tertiary">{{ index + 1 }}.</span>{{ word }}
            </li>
          </ol>
          <BaseButton size="sm" variant="ghost" class="mt-2" @click="stage = 'hidden'">
            {{ $t('common.hide') }}
          </BaseButton>
        </template>

        <template v-else-if="stage === 'confirming'">
          <p class="text-[13px] text-warn">{{ $t('item.revealSeedWarning') }}</p>
          <div class="mt-2 flex gap-2">
            <BaseButton size="sm" variant="danger" @click="stage = 'revealed'">
              {{ $t('item.revealSeed') }}
            </BaseButton>
            <BaseButton size="sm" variant="ghost" @click="stage = 'hidden'">
              {{ $t('common.cancel') }}
            </BaseButton>
          </div>
        </template>

        <template v-else>
          <p class="secret-text text-sm text-primary">••••••••••••</p>
          <BaseButton
            v-if="value"
            size="sm"
            variant="ghost"
            class="mt-2"
            @click="stage = 'confirming'"
          >
            {{ $t('item.revealSeed') }}
          </BaseButton>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ value: string }>()

/**
 * A recovery phrase is the one secret where a single accidental click is
 * unrecoverable, so revealing it takes two deliberate steps with the warning
 * in between.
 */
const stage = ref<'hidden' | 'confirming' | 'revealed'>('hidden')

const words = computed(() => props.value.trim().split(/\s+/).filter(Boolean))

watch(() => props.value, () => (stage.value = 'hidden'))
</script>
