<template>
  <div class="flex flex-col gap-4">
    <div class="card flex items-center gap-4 p-4">
      <div class="relative size-16">
        <svg viewBox="0 0 36 36" class="size-16 -rotate-90">
          <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" stroke-width="3" class="text-hover" />
          <circle
            cx="18"
            cy="18"
            r="16"
            fill="none"
            stroke="currentColor"
            stroke-width="3"
            stroke-linecap="round"
            :class="report.score >= 80 ? 'text-ok' : report.score >= 50 ? 'text-warn' : 'text-bad'"
            :stroke-dasharray="circumference"
            :stroke-dashoffset="circumference * (1 - report.score / 100)"
          />
        </svg>
        <span class="absolute inset-0 flex items-center justify-center text-sm font-semibold text-primary">
          {{ count(report.score) }}
        </span>
      </div>

      <div>
        <p class="text-sm font-medium text-primary">{{ $t('health.score') }}</p>
        <p class="text-[13px] text-tertiary">{{ $t('health.offlineNote') }}</p>
      </div>
    </div>

    <p v-if="isClean" class="card p-4 text-sm text-ok">{{ $t('health.allGood') }}</p>

    <section v-for="group in groups" :key="group.key" class="card overflow-hidden">
      <header class="flex items-center justify-between border-b border-subtle px-4 py-2.5">
        <h3 class="text-[13px] font-medium text-primary">{{ $t(group.labelKey) }}</h3>
        <span class="text-[13px] text-tertiary">{{ count(group.ids.length) }}</span>
      </header>
      <ul v-if="group.ids.length" class="flex flex-col">
        <li
          v-for="id in group.ids"
          :key="id"
          class="border-b border-subtle px-4 py-2 last:border-b-0"
        >
          <button
            type="button"
            class="w-full truncate bidi-auto text-start text-[13px] text-brand"
            @click="$emit('open', id)"
          >
            {{ vault.itemById(id)?.data.title || $t('common.empty') }}
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { analyseVault, type HealthInput } from '~/lib/health'
import { useVaultStore } from '~/stores/vault'

defineEmits<{ open: [string] }>()

const vault = useVaultStore()
const { count } = useFormat()

const circumference = 2 * Math.PI * 16

const inputs = computed<HealthInput[]>(() =>
  vault.activeItems.map((item) => {
    const data = item.data as Record<string, unknown>
    return {
      id: item.id,
      type: item.type,
      title: String(data.title ?? ''),
      password: typeof data.password === 'string' ? data.password : '',
      hasTotp: typeof data.totpSecret === 'string' && data.totpSecret.length > 0,
      secretUpdatedAt: (data.secretUpdatedAt as string | null) ?? null
    }
  })
)

const report = computed(() => analyseVault(inputs.value))

const groups = computed(() => [
  { key: 'weak', labelKey: 'health.weak', ids: report.value.weak },
  { key: 'reused', labelKey: 'health.reused', ids: report.value.reused },
  { key: 'old', labelKey: 'health.old', ids: report.value.old },
  { key: 'noTwoFactor', labelKey: 'health.noTwoFactor', ids: report.value.withoutTwoFactor }
])

const isClean = computed(() => groups.value.every((group) => group.ids.length === 0))
</script>
