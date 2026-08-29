<template>
  <SheetModal :open="ui.exportOpen" :title="$t('transfer.exportTitle')" @close="ui.exportOpen = false">
    <div class="flex flex-col gap-4">
      <label class="card flex cursor-pointer items-start gap-3 p-3">
        <input v-model="mode" type="radio" value="encrypted" class="mt-1 accent-[var(--color-accent)]" />
        <span>
          <span class="block text-sm font-medium text-primary">{{ $t('transfer.exportEncrypted') }}</span>
          <span class="block text-[13px] text-tertiary">{{ $t('transfer.exportEncryptedHint') }}</span>
        </span>
      </label>

      <label class="card flex cursor-pointer items-start gap-3 border-bad p-3">
        <input v-model="mode" type="radio" value="plain" class="mt-1 accent-[var(--color-accent)]" />
        <span>
          <span class="block text-sm font-medium text-bad">{{ $t('transfer.exportPlain') }}</span>
          <span class="block text-[13px] text-secondary">{{ $t('transfer.exportPlainWarning') }}</span>
        </span>
      </label>

      <label v-if="mode === 'plain'" class="flex items-start gap-2 text-[13px] text-secondary">
        <input v-model="acknowledged" type="checkbox" class="mt-0.5 accent-[var(--color-accent)]" />
        <span>{{ $t('transfer.exportPlainConfirm') }}</span>
      </label>
    </div>

    <template #footer>
      <BaseButton variant="primary" :disabled="mode === 'plain' && !acknowledged" @click="download">
        {{ $t('transfer.download') }}
      </BaseButton>
    </template>
  </SheetModal>
</template>

<script setup lang="ts">
import { apiRequest } from '~/lib/api'
import { useUiStore } from '~/stores/ui'
import { useVaultStore } from '~/stores/vault'

const ui = useUiStore()
const vault = useVaultStore()

const mode = ref<'encrypted' | 'plain'>('encrypted')
const acknowledged = ref(false)

function save(contents: string, name: string) {
  const blob = new Blob([contents], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  URL.revokeObjectURL(url)
}

async function download() {
  const stamp = new Date().toISOString().slice(0, 10)

  if (mode.value === 'encrypted') {
    // The server returns the ciphertext exactly as stored, plus the sealed
    // vault key: the backup is openable only with the master password.
    const bundle = await apiRequest<unknown>('/api/export')
    save(JSON.stringify(bundle, null, 2), `vault-backup-${stamp}.json`)
  } else {
    const plain = {
      format: 'passwordmanager-plaintext',
      version: 1,
      warning:
        'This file contains every secret in readable form. Delete it as soon as you are done.',
      exportedAt: new Date().toISOString(),
      items: vault.activeItems.map((item) => ({
        type: item.type,
        folder: vault.folderById(item.folderId ?? '')?.name ?? null,
        tags: item.tagIds.map((id) => vault.tagById(id)?.name ?? null),
        data: item.data
      }))
    }
    save(JSON.stringify(plain, null, 2), `vault-plaintext-${stamp}.json`)
  }

  ui.exportOpen = false
  acknowledged.value = false
}
</script>
