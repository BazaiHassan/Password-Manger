<template>
  <details class="card overflow-hidden">
    <summary class="cursor-pointer select-none px-4 py-2.5 text-[13px] font-medium text-secondary">
      {{ $t('item.history') }}
    </summary>

    <div class="border-t border-subtle">
      <p v-if="versions.length === 0" class="px-4 py-3 text-[13px] text-tertiary">
        {{ $t('item.historyEmpty') }}
      </p>

      <div
        v-for="version in versions"
        :key="version.id"
        class="flex items-center justify-between gap-3 border-b border-subtle px-4 py-2 last:border-b-0"
      >
        <span class="text-[13px] text-secondary">{{ dateTime(version.createdAt) }}</span>
        <BaseButton size="sm" variant="ghost" @click="restore(version)">
          {{ $t('item.restoreVersion') }}
        </BaseButton>
      </div>
    </div>
  </details>
</template>

<script setup lang="ts">
import { apiRequest } from '~/lib/api'
import { decryptJson } from '~/lib/crypto/cipher'
import type { ItemData } from '~/lib/item'
import { useVaultStore } from '~/stores/vault'

const props = defineProps<{ itemId: string }>()
const emit = defineEmits<{ restore: [ItemData] }>()

const vault = useVaultStore()
const { dateTime } = useFormat()

interface HistoryEntry {
  id: string
  encryptedData: string
  createdAt: string
}

const versions = ref<HistoryEntry[]>([])

async function load() {
  try {
    versions.value = await apiRequest<HistoryEntry[]>(`/api/items/${props.itemId}/history`)
  } catch {
    versions.value = []
  }
}

async function restore(version: HistoryEntry) {
  // History rows carry the item id as associated data, exactly like the live
  // blob, so an old version cannot be replayed onto a different item.
  const data = await decryptJson<ItemData>(
    vault.requireKey(),
    version.encryptedData,
    props.itemId
  )
  emit('restore', data)
}

onMounted(load)
watch(() => props.itemId, load)
</script>
