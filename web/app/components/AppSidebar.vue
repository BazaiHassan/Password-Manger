<template>
  <nav
    class="vibrancy flex h-full shrink-0 flex-col border-inline-end border-subtle"
    :style="{ inlineSize: `${settings.sidebarWidth}px` }"
    :aria-label="$t('nav.allItems')"
  >
    <div class="flex-1 overflow-y-auto px-2 py-3">
      <ul class="flex flex-col gap-0.5">
        <SidebarRow
          :label="$t('nav.allItems')"
          :icon="LayoutGrid"
          :active="ui.filter.kind === 'all'"
          :count="vault.activeItems.length"
          @select="ui.setFilter({ kind: 'all' })"
        />
        <SidebarRow
          :label="$t('nav.favorites')"
          :icon="Star"
          :active="ui.filter.kind === 'favorites'"
          :count="favoriteCount"
          @select="ui.setFilter({ kind: 'favorites' })"
        />
      </ul>

      <SidebarSection :title="$t('nav.types')">
        <SidebarRow
          v-for="type in ITEM_TYPES"
          :key="type"
          :label="$t(`types.${type}`)"
          :icon="TYPE_ICONS[type]"
          :active="ui.filter.kind === 'type' && ui.filter.type === type"
          :count="countByType(type)"
          @select="ui.setFilter({ kind: 'type', type })"
        />
      </SidebarSection>

      <SidebarSection :title="$t('nav.smartFolders')">
        <SidebarRow
          v-for="smart in SMART_FOLDERS"
          :key="smart"
          :label="$t(`smart.${smart}`)"
          :icon="Sparkles"
          :active="ui.filter.kind === 'smart' && ui.filter.id === smart"
          @select="ui.setFilter({ kind: 'smart', id: smart })"
        />
      </SidebarSection>

      <SidebarSection :title="$t('nav.folders')" :action-label="$t('nav.newFolder')" @action="addFolder">
        <!-- Dropping onto "no folder" moves items back to the root. -->
        <SidebarRow
          :label="$t('item.noFolder')"
          :icon="FolderOpen"
          drop-target
          :active="false"
          @select="ui.setFilter({ kind: 'all' })"
          @drop-items="(ids) => vault.setItemsFolder(ids, null)"
          @drop-folder="(id) => vault.moveFolder(id, null)"
        />
        <SidebarFolderNode
          v-for="folder in rootFolders"
          :key="folder.id"
          :folder="folder"
          :depth="0"
        />
      </SidebarSection>

      <SidebarSection :title="$t('nav.tags')" :action-label="$t('nav.newTag')" @action="addTag">
        <SidebarRow
          v-for="tag in vault.tags"
          :key="tag.id"
          :label="tag.name"
          :dot-color="tag.color"
          :active="ui.filter.kind === 'tag' && ui.filter.id === tag.id"
          :count="countByTag(tag.id)"
          drop-target
          @select="ui.setFilter({ kind: 'tag', id: tag.id })"
          @context="ui.tagEditor = { id: tag.id }"
          @drop-items="(ids) => vault.addTagToItems(ids, tag.id)"
        />
      </SidebarSection>

      <SidebarSection>
        <SidebarRow
          :label="$t('nav.trash')"
          :icon="Trash2"
          :active="ui.filter.kind === 'trash'"
          :count="vault.trashedItems.length"
          @select="ui.setFilter({ kind: 'trash' })"
        />
      </SidebarSection>
    </div>

    <!-- Drag handle. Uses inline-size rather than width so it stays on the
         correct edge when the interface mirrors for Persian. -->
    <div
      class="absolute inset-block-0 inset-inline-end-0 w-1 cursor-col-resize"
      role="separator"
      aria-orientation="vertical"
      @pointerdown="startResize"
    />
  </nav>
</template>

<script setup lang="ts">
import {
  CreditCard,
  FileText,
  Fingerprint,
  FolderOpen,
  Key,
  KeyRound,
  LayoutGrid,
  Sparkles,
  StickyNote,
  Star,
  Terminal,
  Trash2,
  Wallet,
  Wifi
} from '@lucide/vue'

import { ITEM_TYPES, type ItemType } from '~/lib/item'
import { useSettingsStore } from '~/stores/settings'
import { useUiStore } from '~/stores/ui'
import { useVaultStore } from '~/stores/vault'

const vault = useVaultStore()
const ui = useUiStore()
const settings = useSettingsStore()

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

const SMART_FOLDERS = ['weak', 'reused', 'old', 'noTwoFactor'] as const

const favoriteCount = computed(
  () => vault.activeItems.filter((item) => item.data.favorite).length
)

const rootFolders = computed(() =>
  vault.folders.filter((folder) => folder.parentId === null)
)

function countByType(type: ItemType): number {
  return vault.activeItems.filter((item) => item.type === type).length
}

function countByTag(tagId: string): number {
  return vault.activeItems.filter((item) => item.tagIds.includes(tagId)).length
}

function addFolder() {
  ui.folderEditor = { parentId: null }
}

function addTag() {
  ui.tagEditor = {}
}

function startResize(event: PointerEvent) {
  const startX = event.clientX
  const startWidth = settings.sidebarWidth
  // In an RTL layout the sidebar grows as the pointer moves left, so the
  // delta is mirrored rather than assumed left-to-right.
  const direction = settings.isRtl ? -1 : 1

  function onMove(move: PointerEvent) {
    const next = startWidth + (move.clientX - startX) * direction
    settings.sidebarWidth = Math.min(360, Math.max(180, next))
  }

  function onUp() {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    settings.persist()
  }

  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}
</script>
