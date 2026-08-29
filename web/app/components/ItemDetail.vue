<template>
  <section class="flex h-full min-w-0 flex-1 flex-col bg-surface">
    <div v-if="!item" class="flex flex-1 items-center justify-center px-6">
      <p class="text-center text-sm text-tertiary">{{ $t('item.selectPrompt') }}</p>
    </div>

    <template v-else>
      <header
        :class="[
          'sticky top-0 z-10 flex items-center gap-3 px-5 py-3 transition-[border-color]',
          scrolled ? 'border-b border-subtle vibrancy' : 'border-b border-transparent'
        ]"
      >
        <div class="min-w-0 flex-1">
          <h1 class="truncate bidi-auto text-[17px] font-semibold text-primary">
            {{ item.data.title || $t('common.empty') }}
          </h1>
          <p class="text-[12px] text-tertiary">
            {{ $t(`types.${item.type}`) }} · {{ relative(item.updatedAt) }}
          </p>
        </div>

        <button
          type="button"
          class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
          :aria-label="item.data.favorite ? $t('item.unfavorite') : $t('item.favorite')"
          @click="toggleFavorite"
        >
          <Star :size="16" :class="item.data.favorite ? 'text-warn' : ''" />
        </button>

        <BaseButton v-if="!item.deletedAt" size="sm" @click="ui.editing = true">
          {{ $t('common.edit') }}
        </BaseButton>

        <template v-else>
          <BaseButton size="sm" @click="vault.restoreItem(item.id)">
            {{ $t('common.retry') }}
          </BaseButton>
          <BaseButton size="sm" variant="danger" @click="purge">
            {{ $t('item.purge') }}
          </BaseButton>
        </template>

        <button
          v-if="!item.deletedAt"
          type="button"
          class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-bad"
          :aria-label="$t('common.delete')"
          @click="vault.deleteItem(item.id)"
        >
          <Trash2 :size="15" />
        </button>
      </header>

      <div ref="scroller" class="flex-1 overflow-y-auto px-5 pb-8" @scroll="onScroll">
        <p v-if="item.corrupted" class="card mb-4 border-bad p-3 text-[13px] text-bad">
          {{ $t('errors.decryptFailed') }}
        </p>

        <div class="card overflow-hidden">
          <template v-for="field in fields" :key="field.key">
            <TotpField
              v-if="field.kind === 'totp'"
              :secret="stringValue(field.key)"
              @copy="(code) => copyValue(code, $t('item.totp'))"
            />

            <SeedPhraseField
              v-else-if="field.kind === 'seed'"
              :value="stringValue(field.key)"
            />

            <SecretField
              v-else-if="field.kind === 'secret'"
              :label="$t(field.labelKey)"
              :value="stringValue(field.key)"
              @copy="copyValue(stringValue(field.key), $t(field.labelKey))"
            />

            <FieldRow
              v-else-if="field.kind === 'card-number'"
              :label="$t(field.labelKey)"
              :value="stringValue(field.key)"
              :ltr="true"
              @copy="copyValue(digitsOnly(stringValue(field.key)), $t(field.labelKey))"
            >
              <div class="flex items-center gap-2">
                <p class="secret-text text-sm text-primary">
                  {{ formatCardNumber(stringValue(field.key)) }}
                </p>
                <span v-if="brandLabel" class="rounded-full bg-hover px-2 py-0.5 text-[11px] text-secondary">
                  {{ brandLabel }}
                </span>
              </div>
            </FieldRow>

            <FieldRow
              v-else-if="field.kind === 'url-list'"
              :label="$t(field.labelKey)"
              :value="listValue(field.key).join(' ')"
              :ltr="true"
              @copy="copyValue(listValue(field.key)[0] ?? '', $t(field.labelKey), false)"
            >
              <ul class="flex flex-col gap-0.5">
                <li v-for="(url, index) in listValue(field.key)" :key="index" class="secret-text truncate text-sm text-brand">
                  {{ url }}
                </li>
              </ul>
            </FieldRow>

            <FieldRow
              v-else-if="field.kind === 'date'"
              :label="$t(field.labelKey)"
              :value="stringValue(field.key)"
              :copyable="false"
            >
              <p class="text-sm text-primary">{{ date(stringValue(field.key)) || '—' }}</p>
            </FieldRow>

            <FieldRow
              v-else
              :label="$t(field.labelKey)"
              :value="stringValue(field.key)"
              :ltr="field.ltr"
              @copy="copyValue(stringValue(field.key), $t(field.labelKey), field.ltr)"
            />
          </template>

          <FieldRow
            v-for="(custom, index) in item.data.customFields"
            :key="`custom-${index}`"
            :label="custom.name"
            :value="custom.value"
            :ltr="custom.type === 'hidden'"
            @copy="copyValue(custom.value, custom.name, custom.type === 'hidden')"
          >
            <SecretFieldInline v-if="custom.type === 'hidden'" :value="custom.value" />
            <p v-else-if="custom.type === 'boolean'" class="text-sm text-primary">
              {{ custom.value === 'true' ? $t('common.yes') : $t('common.no') }}
            </p>
            <p v-else-if="custom.type === 'date'" class="text-sm text-primary">
              {{ date(custom.value) }}
            </p>
            <p v-else class="bidi-auto break-words text-sm text-primary">{{ custom.value }}</p>
          </FieldRow>

          <FieldRow v-if="item.data.notes" :label="$t('item.notes')" :value="item.data.notes" :copyable="false">
            <!-- Markdown is rendered then sanitised: a note is user content,
                 and user content is never inserted as trusted HTML. -->
            <div class="prose-notes bidi-plaintext text-sm text-primary" v-html="renderedNotes" />
          </FieldRow>
        </div>

        <WifiQrCode
          v-if="item.type === 'wifi' && stringValue('ssid')"
          class="mt-4"
          :ssid="stringValue('ssid')"
          :password="stringValue('password')"
          :security="stringValue('security')"
        />

        <AttachmentList :item-id="item.id" class="mt-4" />

        <ItemHistoryList :item-id="item.id" class="mt-4" @restore="restoreVersion" />

        <dl class="mt-4 flex flex-wrap gap-x-6 gap-y-1 px-1 text-[12px] text-tertiary">
          <div class="flex gap-1.5">
            <dt>{{ $t('common.created') }}:</dt>
            <dd>{{ dateTime(item.createdAt) }}</dd>
          </div>
          <div class="flex gap-1.5">
            <dt>{{ $t('common.updated') }}:</dt>
            <dd>{{ dateTime(item.updatedAt) }}</dd>
          </div>
          <div class="flex gap-1.5">
            <dt>{{ $t('item.lastUsed') }}:</dt>
            <dd>{{ relative(item.data.lastUsedAt) }}</dd>
          </div>
        </dl>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { Star, Trash2 } from '@lucide/vue'
import DOMPurify from 'dompurify'
import { marked } from 'marked'

import { detectBrand, digitsOnly, formatCardNumber, issuerName } from '~/lib/card'
import { TYPE_FIELDS } from '~/lib/item'
import { useUiStore } from '~/stores/ui'
import { useVaultStore, type VaultItem } from '~/stores/vault'

const props = defineProps<{ item: VaultItem | null }>()

const vault = useVaultStore()
const ui = useUiStore()
const { copy } = useSecretClipboard()
const { date, dateTime, relative } = useFormat()
const { t } = useI18n()

const scroller = ref<HTMLElement>()
const scrolled = ref(false)

function onScroll() {
  scrolled.value = (scroller.value?.scrollTop ?? 0) > 4
}

const fields = computed(() => (props.item ? TYPE_FIELDS[props.item.type] : []))

function stringValue(key: string): string {
  const value = (props.item?.data as Record<string, unknown> | undefined)?.[key]
  return typeof value === 'string' ? value : ''
}

function listValue(key: string): string[] {
  const value = (props.item?.data as Record<string, unknown> | undefined)?.[key]
  return Array.isArray(value) ? (value as string[]).filter(Boolean) : []
}

const brandLabel = computed(() => {
  if (props.item?.type !== 'card') return ''
  const number = stringValue('cardNumber')
  if (!number) return ''
  return issuerName(number) ?? detectBrand(number).toUpperCase()
})

const renderedNotes = computed(() =>
  DOMPurify.sanitize(marked.parse(props.item?.data.notes ?? '', { async: false }) as string)
)

async function copyValue(value: string, label: string, sensitive = true) {
  if (!value || !props.item) return
  await copy(value, label, sensitive)
  await vault.markUsed(props.item.id)
}

async function toggleFavorite() {
  if (!props.item) return
  await vault.updateItem(props.item.id, {
    ...props.item.data,
    favorite: !props.item.data.favorite
  })
}

async function purge() {
  if (!props.item) return
  if (!window.confirm(t('item.purgeConfirm'))) return
  await vault.purgeItem(props.item.id)
  ui.clearSelection()
}

async function restoreVersion(data: VaultItem['data']) {
  if (!props.item) return
  await vault.updateItem(props.item.id, data)
}
</script>

<style scoped>
.prose-notes :deep(p) {
  margin-block: 0.35rem;
}

.prose-notes :deep(ul),
.prose-notes :deep(ol) {
  margin-block: 0.35rem;
  padding-inline-start: 1.25rem;
  list-style: revert;
}

.prose-notes :deep(code) {
  font-family: var(--font-mono);
  font-size: 0.9em;
  background-color: var(--color-bg-hover);
  padding: 0.1em 0.3em;
  border-radius: 4px;
}

.prose-notes :deep(a) {
  color: var(--color-accent);
}
</style>
