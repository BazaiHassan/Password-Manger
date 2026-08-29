<template>
  <div class="flex h-dvh overflow-hidden">
    <AppSidebar v-if="!settings.sidebarCollapsed" class="relative hidden md:flex" />

    <ItemList
      ref="list"
      :visible="visibleItems"
      class="hidden sm:flex"
      @create="startCreate"
      @copy-field="copyField"
    />

    <div class="flex min-w-0 flex-1 flex-col">
      <div class="flex items-center justify-between gap-2 px-4 pt-3 sm:hidden">
        <BaseButton size="sm" variant="ghost" @click="settings.sidebarCollapsed = !settings.sidebarCollapsed">
          <PanelLeft :size="15" />
        </BaseButton>
        <BaseButton size="sm" variant="ghost" @click="startCreate">
          <Plus :size="15" />
        </BaseButton>
      </div>

      <div class="flex items-center justify-end gap-1 px-4 py-2">
        <button
          type="button"
          class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
          :aria-label="$t('generator.title')"
          @click="ui.generatorOpen = true"
        >
          <Wand :size="15" />
        </button>
        <button
          type="button"
          class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
          :aria-label="$t('health.title')"
          @click="ui.healthOpen = true"
        >
          <ShieldCheck :size="15" />
        </button>
        <button
          type="button"
          class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
          :aria-label="$t('transfer.importTitle')"
          @click="ui.importOpen = true"
        >
          <Upload :size="15" />
        </button>
        <button
          type="button"
          class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
          :aria-label="$t('transfer.exportTitle')"
          @click="ui.exportOpen = true"
        >
          <Download :size="15" />
        </button>

        <span class="mx-1 h-4 w-px bg-subtle" aria-hidden="true" />

        <button
          type="button"
          class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
          :aria-label="$t('lock.lockNow')"
          @click="lock.lockNow()"
        >
          <Lock :size="15" />
        </button>
        <NuxtLink
          to="/settings"
          class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-primary"
          :aria-label="$t('settings.title')"
        >
          <Settings :size="15" />
        </NuxtLink>
      </div>

      <div v-if="ui.editing || ui.creatingType" class="min-h-0 flex-1 overflow-y-auto px-5 pb-8">
        <h2 class="mb-4 text-[15px] font-semibold text-primary">
          {{ ui.creatingType ? $t('item.newOfType', { type: $t(`types.${ui.creatingType}`) }) : $t('common.edit') }}
        </h2>

        <SegmentedControlTypePicker
          v-if="ui.creatingType"
          v-model="ui.creatingType"
          class="mb-4"
        />

        <ItemEditor
          :key="editorKey"
          :type="ui.creatingType ?? selectedItem!.type"
          :model-value="ui.creatingType ? undefined : selectedItem?.data"
          :saving="saving"
          @save="saveItem"
          @cancel="cancelEdit"
        />
      </div>

      <ItemDetail v-else :item="selectedItem" class="min-h-0 flex-1" />
    </div>

    <LockCountdown />

    <CommandPalette @lock="lock.lockNow()" @new-item="startCreate" />

    <SheetModal :open="ui.generatorOpen" :title="$t('generator.title')" @close="ui.generatorOpen = false">
      <PasswordGenerator />
    </SheetModal>

    <SheetModal :open="ui.healthOpen" :title="$t('health.title')" @close="ui.healthOpen = false">
      <HealthDashboard @open="openFromHealth" />
    </SheetModal>

    <ImportSheet />
    <ExportSheet />
    <FolderEditorSheet />
    <TagEditorSheet />

    <SheetModal :open="ui.shortcutsOpen" :title="$t('shortcuts.title')" @close="ui.shortcutsOpen = false">
      <ShortcutsHelp />
    </SheetModal>
  </div>
</template>

<script setup lang="ts">
import {
  Download,
  Lock,
  PanelLeft,
  Plus,
  Settings,
  ShieldCheck,
  Upload,
  Wand
} from '@lucide/vue'

import { analyseVault, type HealthInput } from '~/lib/health'
import { PRIMARY_IDENTIFIER_FIELD, PRIMARY_SECRET_FIELD, type ItemData, type ItemType } from '~/lib/item'
import { useAuthStore } from '~/stores/auth'
import { useSettingsStore } from '~/stores/settings'
import { useUiStore } from '~/stores/ui'
import { useVaultStore, type VaultItem } from '~/stores/vault'

const auth = useAuthStore()
const vault = useVaultStore()
const ui = useUiStore()
const settings = useSettingsStore()
const router = useRouter()
const { t } = useI18n()
const { copy } = useSecretClipboard()

const list = ref<{ focusSearch: () => void }>()
const saving = ref(false)

onMounted(async () => {
  if (!auth.signedIn && !(await auth.restore())) return void router.replace('/login')
  if (!vault.unlocked) return void router.replace('/unlock')
  await vault.load()
})

const lock = useAutoLock()

const query = computed(() => ui.query)
const scopeItems = computed<VaultItem[]>(() => {
  const filter = ui.filter
  if (filter.kind === 'trash') return vault.trashedItems

  const active = vault.activeItems
  switch (filter.kind) {
    case 'favorites':
      return active.filter((item) => item.data.favorite)
    case 'type':
      return active.filter((item) => item.type === filter.type)
    case 'folder':
      return active.filter((item) => item.folderId === filter.id)
    case 'tag':
      return active.filter((item) => item.tagIds.includes(filter.id))
    case 'smart':
      return active.filter((item) => smartIds.value.has(item.id))
    default:
      return active
  }
})

const smartIds = computed(() => {
  const filter = ui.filter
  if (filter.kind !== 'smart') return new Set<string>()

  const inputs: HealthInput[] = vault.activeItems.map((item) => {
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

  const report = analyseVault(inputs)
  const byId = {
    weak: report.weak,
    reused: report.reused,
    old: report.old,
    noTwoFactor: report.withoutTwoFactor
  }
  return new Set(byId[filter.id])
})

const { results } = useSearch(scopeItems, query)

const visibleItems = computed(() => {
  const items = [...results.value]
  const direction = settings.sortAscending ? 1 : -1

  items.sort((first, second) => {
    switch (settings.sortField) {
      case 'title':
        return first.data.title.localeCompare(second.data.title, settings.locale) * -direction
      case 'created':
        return (Date.parse(first.createdAt) - Date.parse(second.createdAt)) * direction
      case 'lastUsed':
        return (
          (Date.parse(first.data.lastUsedAt ?? '0') - Date.parse(second.data.lastUsedAt ?? '0')) *
          direction
        )
      case 'usage':
        return ((first.data.useCount ?? 0) - (second.data.useCount ?? 0)) * direction
      default:
        return (Date.parse(first.updatedAt) - Date.parse(second.updatedAt)) * direction
    }
  })
  return items
})

const selectedItem = computed(() => (ui.selectedId ? vault.itemById(ui.selectedId) ?? null : null))
const editorKey = computed(() => `${ui.creatingType ?? ''}-${ui.selectedId ?? ''}`)

function startCreate() {
  ui.creatingType = 'login'
  ui.editing = false
}

function cancelEdit() {
  ui.creatingType = null
  ui.editing = false
}

async function saveItem(data: ItemData) {
  saving.value = true
  try {
    if (ui.creatingType) {
      const folderId = ui.filter.kind === 'folder' ? ui.filter.id : null
      const tagIds = ui.filter.kind === 'tag' ? [ui.filter.id] : []
      const created = await vault.createItem(ui.creatingType, data, folderId, tagIds)
      ui.select(created.id)
    } else if (selectedItem.value) {
      await vault.updateItem(selectedItem.value.id, data)
    }
    ui.toast('toast.saved', {}, 'success')
    cancelEdit()
  } finally {
    saving.value = false
  }
}

async function copyField(item: VaultItem, field: string) {
  const value = (item.data as Record<string, unknown>)[field]
  if (typeof value !== 'string' || !value) return
  await copy(value, t('common.copy'))
  await vault.markUsed(item.id)
}

function openFromHealth(id: string) {
  ui.healthOpen = false
  ui.setFilter({ kind: 'all' })
  ui.select(id)
}

function moveSelection(delta: number) {
  const ids = visibleItems.value.map((item) => item.id)
  if (ids.length === 0) return
  const current = ui.selectedId ? ids.indexOf(ui.selectedId) : -1
  const next = Math.min(ids.length - 1, Math.max(0, current + delta))
  ui.select(ids[next]!)
}

useShortcuts({
  lock: () => lock.lockNow(),
  newItem: startCreate,
  focusSearch: () => list.value?.focusSearch(),
  openSettings: () => void router.push('/settings'),
  moveSelection,
  copyPassword: () => {
    const item = selectedItem.value
    if (!item) return
    const field = PRIMARY_SECRET_FIELD[item.type]
    if (field) void copyField(item, field)
  },
  copyUsername: () => {
    const item = selectedItem.value
    if (!item) return
    const field = PRIMARY_IDENTIFIER_FIELD[item.type]
    if (field) void copyField(item, field)
  }
})
</script>
