<template>
  <SheetModal :open="ui.importOpen" :title="$t('transfer.importTitle')" @close="close">
    <div class="flex flex-col gap-4">
      <p class="text-[13px] text-tertiary">{{ $t('transfer.parsedInBrowser') }}</p>

      <label class="flex flex-col gap-1.5">
        <span class="text-[13px] font-medium text-secondary">{{ $t('transfer.importSource') }}</span>
        <select
          v-model="source"
          class="rounded-[var(--radius-control)] border border-subtle bg-surface px-2.5 py-1.5 text-sm text-primary"
        >
          <option v-for="option in SOURCES" :key="option" :value="option">
            {{ $t(`transfer.sources.${option}`) }}
          </option>
        </select>
      </label>

      <input
        type="file"
        accept=".csv,.json,.txt"
        class="text-[13px] text-secondary file:me-3 file:rounded-[var(--radius-control)] file:border file:border-subtle file:bg-surface file:px-3 file:py-1.5 file:text-[13px] file:text-primary"
        @change="onFile"
      />

      <p v-if="error" class="text-[13px] text-bad">{{ error }}</p>

      <template v-if="parsed.length">
        <div class="flex flex-col gap-1 text-[13px]">
          <p class="text-secondary">
            {{ $t('transfer.willImport', { count: count(rows.length) }) }}
          </p>
          <p v-if="mergedInFile > 0" class="text-tertiary">
            {{ $t('transfer.duplicatesInFile', { count: count(mergedInFile) }) }}
          </p>
          <p v-if="alreadyPresent > 0" class="text-tertiary">
            {{ $t('transfer.alreadyInVault', { count: count(alreadyPresent) }) }}
          </p>
        </div>

        <label v-if="alreadyPresent > 0" class="flex items-start gap-2 text-[13px] text-secondary">
          <input v-model="skipExisting" type="checkbox" class="mt-0.5 accent-[var(--color-accent)]" />
          <span>{{ $t('transfer.skipExisting') }}</span>
        </label>

        <p v-if="rows.length === 0" class="text-[13px] text-warn">
          {{ $t('transfer.nothingToImport') }}
        </p>

        <div class="card max-h-64 overflow-auto">
          <table class="w-full text-[13px]">
            <thead class="sticky top-0 bg-elevated text-tertiary">
              <tr>
                <th class="px-3 py-1.5 text-start font-medium">{{ $t('item.title') }}</th>
                <th class="px-3 py-1.5 text-start font-medium">{{ $t('item.username') }}</th>
                <th class="px-3 py-1.5 text-start font-medium">{{ $t('common.select') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in rows.slice(0, 100)" :key="index" class="border-t border-subtle">
                <td class="max-w-40 truncate bidi-auto px-3 py-1.5 text-primary">{{ row.title }}</td>
                <td class="max-w-40 truncate px-3 py-1.5 text-secondary">{{ row.username }}</td>
                <td class="px-3 py-1.5 text-tertiary">{{ $t(`types.${row.type}`) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>

    <template #footer>
      <div class="flex items-center gap-2">
        <BaseButton variant="primary" :disabled="rows.length === 0" :loading="importing" @click="runImport">
          {{ $t('transfer.import') }}
        </BaseButton>
        <BaseButton variant="ghost" @click="close">{{ $t('common.cancel') }}</BaseButton>
      </div>
    </template>
  </SheetModal>
</template>

<script setup lang="ts">
import {
  dedupeRows,
  parseImport,
  rowFingerprint,
  toItemData,
  type ImportSource,
  type ParsedRow
} from '~/lib/import/parsers'
import { useUiStore } from '~/stores/ui'
import { useVaultStore } from '~/stores/vault'

const ui = useUiStore()
const vault = useVaultStore()
const { t } = useI18n()
const { count } = useFormat()

const SOURCES: ImportSource[] = ['chrome', 'bitwarden', 'onepassword', 'lastpass', 'keepass']

const source = ref<ImportSource>('chrome')
/** Rows as they came out of the file, after in-file de-duplication. */
const parsed = ref<ParsedRow[]>([])
const mergedInFile = ref(0)
const skipExisting = ref(true)
const error = ref('')
const importing = ref(false)

/**
 * Fingerprints of what is already stored, so a second import of the same
 * browser export does not double every entry.
 */
const existingFingerprints = computed(
  () =>
    new Set(
      vault.activeItems.map((item) => {
        const data = item.data as Record<string, unknown>
        return rowFingerprint({
          username: typeof data.username === 'string' ? data.username : '',
          urls: Array.isArray(data.urls) ? (data.urls as string[]) : [],
          title: String(data.title ?? '')
        })
      })
    )
)

const alreadyPresent = computed(
  () => parsed.value.filter((row) => existingFingerprints.value.has(rowFingerprint(row))).length
)

const rows = computed(() =>
  skipExisting.value
    ? parsed.value.filter((row) => !existingFingerprints.value.has(rowFingerprint(row)))
    : parsed.value
)

async function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  error.value = ''
  try {
    const text = await file.text()
    const all = parseImport(file.name, text, source.value).filter(
      (row) => row.title || row.username || row.urls.length > 0
    )
    const deduped = dedupeRows(all)
    parsed.value = deduped.rows
    mergedInFile.value = deduped.removed
  } catch {
    parsed.value = []
    mergedInFile.value = 0
    error.value = t('transfer.importFailed')
  }
}

async function runImport() {
  // A second click while the first run is in flight must not start another
  // pass over the same rows.
  if (importing.value) return

  // Snapshot before the first await: `rows` is a computed over the vault's
  // own contents, and the import is about to change those contents.
  const batch = rows.value.map((row) => ({ type: row.type, data: toItemData(row) }))
  if (batch.length === 0) return

  importing.value = true
  try {
    const result = await vault.importItems(batch)
    ui.toast('transfer.importDone', { count: count(result.created) }, 'success')
    close()
  } catch {
    error.value = t('errors.generic')
  } finally {
    importing.value = false
  }
}

function close() {
  ui.importOpen = false
  parsed.value = []
  mergedInFile.value = 0
  error.value = ''
}
</script>
