<template>
  <section class="card overflow-hidden">
    <header class="flex items-center justify-between border-b border-subtle px-4 py-2.5">
      <h3 class="text-[13px] font-medium text-primary">{{ $t('item.attachments') }}</h3>
      <label
        class="cursor-pointer rounded-[var(--radius-control)] px-2 py-1 text-[13px] text-brand hover:bg-hover"
      >
        {{ $t('item.addAttachment') }}
        <input type="file" class="hidden" @change="onFile" />
      </label>
    </header>

    <p v-if="error" class="border-b border-subtle px-4 py-2 text-[13px] text-bad">{{ error }}</p>

    <p v-if="!busy && attachments.length === 0" class="px-4 py-3 text-[13px] text-tertiary">
      {{ $t('common.empty') }}
    </p>

    <ul>
      <li
        v-for="attachment in attachments"
        :key="attachment.id"
        class="flex items-center gap-3 border-b border-subtle px-4 py-2 last:border-b-0"
      >
        <Paperclip :size="14" class="shrink-0 text-tertiary" />
        <span class="min-w-0 flex-1 truncate bidi-auto text-[13px] text-primary">
          {{ attachment.name }}
        </span>
        <span class="shrink-0 text-[12px] text-tertiary">{{ humanSize(attachment.sizeBytes) }}</span>
        <button
          type="button"
          class="rounded p-1 text-tertiary hover:bg-hover hover:text-primary"
          :aria-label="$t('transfer.download')"
          @click="download(attachment)"
        >
          <Download :size="14" />
        </button>
        <button
          type="button"
          class="rounded p-1 text-tertiary hover:bg-hover hover:text-bad"
          :aria-label="$t('common.delete')"
          @click="remove(attachment)"
        >
          <Trash2 :size="14" />
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { Download, Paperclip, Trash2 } from '@lucide/vue'

import { apiRequest } from '~/lib/api'
import { decrypt, encrypt } from '~/lib/crypto/cipher'
import { base64ToBytes, bytesToBase64 } from '~/lib/crypto/encoding'
import { useAuthStore } from '~/stores/auth'
import { useVaultStore } from '~/stores/vault'

const props = defineProps<{ itemId: string }>()

const vault = useVaultStore()
const auth = useAuthStore()
const { t } = useI18n()
const { count } = useFormat()

interface ApiAttachment {
  id: string
  itemId: string
  encryptedFilename: string
  encryptedBlob?: string
  sizeBytes: number
  createdAt: string
}

interface Attachment {
  id: string
  name: string
  sizeBytes: number
}

const attachments = ref<Attachment[]>([])
const busy = ref(false)
const error = ref('')

function humanSize(bytes: number): string {
  const units = ['B', 'KB', 'MB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${count(Math.round(value * 10) / 10)} ${units[unit]}`
}

async function load() {
  busy.value = true
  try {
    const rows = await apiRequest<ApiAttachment[]>(`/api/items/${props.itemId}/attachments`)
    const key = vault.requireKey()
    attachments.value = await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        sizeBytes: row.sizeBytes,
        name: await decrypt(key, row.encryptedFilename, row.id).catch(() => '—')
      }))
    )
  } catch {
    attachments.value = []
  } finally {
    busy.value = false
  }
}

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  error.value = ''
  if (file.size > auth.maxAttachmentBytes) {
    error.value = t('item.attachmentTooLarge', { size: humanSize(auth.maxAttachmentBytes) })
    return
  }

  busy.value = true
  try {
    const key = vault.requireKey()
    // The id exists before encryption because it is the associated data for
    // both the filename and the body.
    const id = crypto.randomUUID()
    const bytes = new Uint8Array(await file.arrayBuffer())

    await apiRequest(`/api/items/${props.itemId}/attachments`, {
      method: 'POST',
      body: {
        id,
        encryptedFilename: await encrypt(key, file.name, id),
        encryptedBlob: await encrypt(key, bytesToBase64(bytes), id),
        sizeBytes: file.size
      }
    })
    await load()
  } catch {
    error.value = t('errors.generic')
  } finally {
    busy.value = false
  }
}

async function download(attachment: Attachment) {
  const row = await apiRequest<ApiAttachment>(`/api/attachments/${attachment.id}`)
  const key = vault.requireKey()
  const bytes = base64ToBytes(await decrypt(key, row.encryptedBlob!, row.id))

  const url = URL.createObjectURL(new Blob([bytes]))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = attachment.name
  anchor.click()
  URL.revokeObjectURL(url)
}

async function remove(attachment: Attachment) {
  await apiRequest(`/api/attachments/${attachment.id}`, { method: 'DELETE' })
  attachments.value = attachments.value.filter((row) => row.id !== attachment.id)
}

onMounted(load)
watch(() => props.itemId, load)
</script>
