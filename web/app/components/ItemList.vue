<template>
  <section
    class="flex h-full shrink-0 flex-col border-inline-end border-subtle bg-app"
    :style="{ inlineSize: `${settings.listWidth}px` }"
  >
    <!-- Unified toolbar: no separator until the list scrolls under it. -->
    <header
      :class="[
        'sticky top-0 z-10 flex flex-col gap-2 px-3 py-2.5 transition-[border-color,backdrop-filter]',
        scrolled ? 'border-b border-subtle vibrancy' : 'border-b border-transparent'
      ]"
    >
      <div class="flex items-center gap-2">
        <div class="relative flex-1">
          <Search :size="14" class="absolute inset-inline-start-2 top-1/2 -translate-y-1/2 text-tertiary" />
          <input
            ref="searchField"
            :value="ui.query"
            type="search"
            dir="auto"
            :placeholder="$t('common.search')"
            class="w-full rounded-[var(--radius-control)] border border-subtle bg-surface py-1.5 pe-2.5 ps-7 text-[13px] text-primary placeholder:text-tertiary focus:border-brand focus:outline-none"
            @input="ui.query = ($event.target as HTMLInputElement).value"
          />
        </div>

        <button
          type="button"
          class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
          :aria-label="$t('list.sortBy')"
          @click="cycleSort"
        >
          <ArrowUpDown :size="14" />
        </button>

        <button
          type="button"
          class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
          :aria-label="$t('item.new')"
          @click="$emit('create')"
        >
          <Plus :size="15" />
        </button>
      </div>

      <p v-if="ui.selectedIds.length <= 1" class="px-0.5 text-[11px] text-tertiary">
        {{ $t('list.itemCount', { count: count(visible.length) }) }}
      </p>

      <!-- Bulk bar. Appears only with a real multi-selection, so it never
           competes with the single-item case. -->
      <div
        v-else
        class="flex items-center gap-1.5 rounded-[var(--radius-control)] bg-hover px-2 py-1"
      >
        <span class="me-auto text-[11px] text-secondary">
          {{ $t('item.countSelected', { count: count(ui.selectedIds.length) }) }}
        </span>
        <button
          type="button"
          class="rounded p-1 text-tertiary hover:bg-surface hover:text-primary"
          :aria-label="$t('common.move')"
          @click="bulkMove"
        >
          <FolderInput :size="14" />
        </button>
        <button
          type="button"
          class="rounded p-1 text-tertiary hover:bg-surface hover:text-primary"
          :aria-label="$t('nav.tags')"
          @click="bulkTag"
        >
          <TagIcon :size="14" />
        </button>
        <button
          type="button"
          class="rounded p-1 text-tertiary hover:bg-surface hover:text-bad"
          :aria-label="$t('common.delete')"
          @click="bulkDelete"
        >
          <Trash2 :size="14" />
        </button>
        <button
          type="button"
          class="rounded p-1 text-tertiary hover:bg-surface hover:text-primary"
          :aria-label="$t('common.clear')"
          @click="ui.clearSelection()"
        >
          <X :size="14" />
        </button>
      </div>
    </header>

    <div ref="scroller" class="flex-1 overflow-y-auto px-2 pb-3" @scroll="onScroll">
      <p v-if="visible.length === 0" class="px-2 py-8 text-center text-[13px] text-tertiary">
        {{ ui.query ? $t('list.noResults') : $t('common.empty') }}
      </p>

      <ul class="flex flex-col gap-0.5">
        <li v-for="item in visible" :key="item.id">
          <button
            type="button"
            :class="[
              'flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-start',
              'transition-colors duration-[var(--duration-fast)]',
              ui.selectedIds.includes(item.id)
                ? 'bg-brand text-on-brand'
                : 'text-primary hover:bg-hover'
            ]"
            draggable="true"
            @click="onRowClick(item.id, $event)"
            @contextmenu.prevent="openMenu(item.id, $event)"
            @dragstart="onDragStart(item.id, $event)"
          >
            <component :is="TYPE_ICONS[item.type]" :size="15" class="shrink-0 opacity-70" />

            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-1.5">
                <span class="min-w-0 flex-1 truncate bidi-auto text-[13px] font-medium">
                  <template v-for="(segment, index) in titleSegments(item)" :key="index">
                    <mark
                      v-if="segment.match"
                      class="rounded-[2px] bg-warn/35 text-inherit"
                    >{{ segment.text }}</mark>
                    <template v-else>{{ segment.text }}</template>
                  </template>
                </span>
                <Star v-if="item.data.favorite" :size="12" class="shrink-0" />
              </span>
              <span class="mt-0.5 block truncate text-[11px] opacity-65" :class="subtitleLtr(item) ? 'secret-text' : 'bidi-auto'">
                {{ subtitle(item) }}
              </span>
            </span>

            <span
              v-for="tagId in item.tagIds.slice(0, 3)"
              :key="tagId"
              class="size-2 shrink-0 rounded-full"
              :style="{ backgroundColor: `var(--tag-${vault.tagById(tagId)?.color ?? 'gray'})` }"
            />
          </button>
        </li>
      </ul>
    </div>

    <ContextMenu
      :open="menu.open"
      :x="menu.x"
      :y="menu.y"
      :entries="menuEntries"
      @close="menu.open = false"
    />
  </section>
</template>

<script setup lang="ts">
import {
  ArrowUpDown,
  Copy,
  CreditCard,
  FileText,
  Fingerprint,
  FolderInput,
  Key,
  KeyRound,
  Plus,
  Search,
  Star,
  StickyNote,
  Tag as TagIcon,
  Terminal,
  Trash2,
  User,
  X,
  Wallet,
  Wifi
} from '@lucide/vue'

import { PRIMARY_IDENTIFIER_FIELD, PRIMARY_SECRET_FIELD, type ItemType } from '~/lib/item'
import { ITEM_DRAG_TYPE } from '~/lib/drag'
import { highlightSegments } from '~/composables/useSearch'
import { useSettingsStore } from '~/stores/settings'
import { useUiStore } from '~/stores/ui'
import { useVaultStore, type VaultItem } from '~/stores/vault'

const props = defineProps<{ visible: VaultItem[] }>()
const emit = defineEmits<{ create: []; copyField: [VaultItem, string] }>()

const vault = useVaultStore()
const ui = useUiStore()
const settings = useSettingsStore()
const { t } = useI18n()
const { count } = useFormat()

const TYPE_ICONS: Record<ItemType, unknown> = {
  login: KeyRound,
  card: CreditCard,
  note: StickyNote,
  identity: Fingerprint,
  api_key: Key,
  ssh_key: Terminal,
  wifi: Wifi,
  document: FileText,
  crypto_wallet: Wallet
}

const searchField = ref<HTMLInputElement>()
const scroller = ref<HTMLElement>()
const scrolled = ref(false)

function onScroll() {
  scrolled.value = (scroller.value?.scrollTop ?? 0) > 4
}

function titleSegments(item: VaultItem) {
  const title = item.data.title || t('common.empty')
  return highlightSegments(title, ui.query)
}

function subtitle(item: VaultItem): string {
  const field = PRIMARY_IDENTIFIER_FIELD[item.type]
  if (!field) return ''
  return String((item.data as Record<string, unknown>)[field] ?? '')
}

function subtitleLtr(item: VaultItem): boolean {
  return ['card', 'api_key', 'ssh_key', 'crypto_wallet', 'document'].includes(item.type)
}

function onRowClick(id: string, event: MouseEvent) {
  if (event.shiftKey && ui.anchorId) {
    const ids = props.visible.map((item) => item.id)
    const from = ids.indexOf(ui.anchorId)
    const to = ids.indexOf(id)
    if (from >= 0 && to >= 0) {
      const [start, end] = from < to ? [from, to] : [to, from]
      ui.selectRange(ids.slice(start, end + 1))
      return
    }
  }
  if (event.metaKey || event.ctrlKey) {
    ui.toggleSelection(id)
    return
  }
  ui.select(id)
}

/**
 * Dragging a row carries the whole selection when the row is part of one, so
 * dragging five selected items onto a folder moves all five.
 */
function onDragStart(id: string, event: DragEvent) {
  const ids = ui.selectedIds.includes(id) ? [...ui.selectedIds] : [id]
  event.dataTransfer?.setData(ITEM_DRAG_TYPE, JSON.stringify(ids))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

/** The rows a bulk action applies to: the selection, or the clicked row. */
function targetIds(fallbackId: string): string[] {
  return ui.selectedIds.length > 1 && ui.selectedIds.includes(fallbackId)
    ? [...ui.selectedIds]
    : [fallbackId]
}

async function bulkMove() {
  const folderId = await pickFolder()
  if (folderId === undefined) return
  await vault.setItemsFolder([...ui.selectedIds], folderId)
}

async function bulkTag() {
  const tagId = pickTag()
  if (!tagId) return
  await vault.addTagToItems([...ui.selectedIds], tagId)
}

async function bulkDelete() {
  await vault.deleteItems([...ui.selectedIds])
  ui.clearSelection()
}

/** Returns a folder id, null for the root, or undefined if cancelled. */
async function pickFolder(): Promise<string | null | undefined> {
  if (vault.folders.length === 0) return null
  const lines = vault.folders.map((folder, index) => `${index + 1}. ${folder.name}`).join('\n')
  const answer = window.prompt(`${t('common.move')}\n${lines}\n0 = ${t('item.noFolder')}`)
  if (answer === null) return undefined
  const index = Number(answer)
  if (index === 0) return null
  return vault.folders[index - 1]?.id ?? undefined
}

function pickTag(): string | undefined {
  if (vault.tags.length === 0) return undefined
  const lines = vault.tags.map((tag, index) => `${index + 1}. ${tag.name}`).join('\n')
  const answer = window.prompt(`${t('nav.tags')}\n${lines}`)
  if (answer === null) return undefined
  return vault.tags[Number(answer) - 1]?.id
}

const menu = reactive({ open: false, x: 0, y: 0, id: '' })

function openMenu(id: string, event: MouseEvent) {
  if (!ui.selectedIds.includes(id)) ui.select(id)
  menu.id = id
  menu.x = event.clientX
  menu.y = event.clientY
  menu.open = true
}

const menuEntries = computed(() => {
  const item = vault.itemById(menu.id)
  if (!item) return []

  const entries = []
  const secretField = PRIMARY_SECRET_FIELD[item.type]
  const identifierField = PRIMARY_IDENTIFIER_FIELD[item.type]

  if (identifierField) {
    entries.push({
      id: 'copy-username',
      label: t('shortcuts.copyUsername'),
      icon: User,
      run: () => emit('copyField', item, identifierField)
    })
  }
  if (secretField) {
    entries.push({
      id: 'copy-password',
      label: t('shortcuts.copyPassword'),
      icon: Copy,
      run: () => emit('copyField', item, secretField)
    })
  }
  entries.push({
    id: 'move',
    label: t('common.move'),
    icon: FolderInput,
    run: () => void moveSelection(item.id)
  })
  entries.push({
    id: 'tag',
    label: t('nav.tags'),
    icon: TagIcon,
    run: () => void tagSelection(item.id)
  })
  entries.push({
    id: 'delete',
    label: t('common.delete'),
    icon: Trash2,
    tone: 'danger' as const,
    run: () => void vault.deleteItems(targetIds(item.id))
  })
  return entries
})

async function moveSelection(id: string) {
  const folderId = await pickFolder()
  if (folderId === undefined) return
  await vault.setItemsFolder(targetIds(id), folderId)
}

async function tagSelection(id: string) {
  const tagId = pickTag()
  if (!tagId) return
  await vault.addTagToItems(targetIds(id), tagId)
}

function cycleSort() {
  const order = ['updated', 'title', 'created', 'lastUsed', 'usage'] as const
  const next = (order.indexOf(settings.sortField as never) + 1) % order.length
  settings.sortField = order[next]!
  settings.persist()
}

defineExpose({ focusSearch: () => searchField.value?.focus() })
</script>
