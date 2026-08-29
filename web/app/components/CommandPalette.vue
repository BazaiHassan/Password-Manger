<template>
  <SheetModal :open="ui.paletteOpen" @close="ui.paletteOpen = false">
    <div class="flex flex-col gap-3">
      <input
        ref="field"
        v-model="query"
        type="text"
        dir="auto"
        :placeholder="$t('palette.placeholder')"
        class="w-full bg-transparent text-[17px] text-primary placeholder:text-tertiary focus:outline-none"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter.prevent="runActive"
      />

      <p v-if="rows.length === 0" class="py-6 text-center text-[13px] text-tertiary">
        {{ $t('palette.noResults') }}
      </p>

      <ul v-else class="flex max-h-[50dvh] flex-col gap-0.5 overflow-y-auto">
        <li v-for="(row, index) in rows" :key="row.id">
          <button
            type="button"
            :class="[
              'flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-start text-[13px]',
              index === activeIndex ? 'bg-brand text-on-brand' : 'text-primary hover:bg-hover'
            ]"
            @click="run(row)"
            @mouseenter="activeIndex = index"
          >
            <component :is="row.icon" :size="15" class="shrink-0 opacity-75" />
            <span class="min-w-0 flex-1 truncate bidi-auto">{{ row.label }}</span>
            <span class="shrink-0 text-[11px] opacity-60">{{ row.group }}</span>
          </button>
        </li>
      </ul>
    </div>
  </SheetModal>
</template>

<script setup lang="ts">
import {
  Command,
  Download,
  Languages,
  Lock,
  Palette,
  Plus,
  SearchCode,
  Settings,
  ShieldCheck,
  Upload,
  Wand
} from '@lucide/vue'
import type { Component } from 'vue'

import { normalizeForSearch } from '~/lib/normalize'
import { useAuthStore } from '~/stores/auth'
import { useSettingsStore } from '~/stores/settings'
import { useUiStore } from '~/stores/ui'
import { useVaultStore } from '~/stores/vault'

const emit = defineEmits<{ lock: []; newItem: [] }>()

const ui = useUiStore()
const vault = useVaultStore()
const settings = useSettingsStore()
const auth = useAuthStore()
const router = useRouter()
const { t } = useI18n()
const { copy } = useSecretClipboard()

interface PaletteRow {
  id: string
  label: string
  group: string
  icon: Component
  run: () => void
}

const field = ref<HTMLInputElement>()
const query = ref('')
const activeIndex = ref(0)

const commands = computed<PaletteRow[]>(() => {
  const list: PaletteRow[] = [
    {
      id: 'lock',
      label: t('palette.commandLock'),
      group: t('palette.commands'),
      icon: Lock,
      run: () => emit('lock')
    },
    {
      id: 'new',
      label: t('palette.commandNewItem'),
      group: t('palette.commands'),
      icon: Plus,
      run: () => emit('newItem')
    },
    {
      id: 'generator',
      label: t('palette.commandGenerator'),
      group: t('palette.commands'),
      icon: Wand,
      run: () => (ui.generatorOpen = true)
    },
    {
      id: 'health',
      label: t('palette.commandHealth'),
      group: t('palette.commands'),
      icon: ShieldCheck,
      run: () => (ui.healthOpen = true)
    },
    {
      id: 'export',
      label: t('palette.commandExport'),
      group: t('palette.commands'),
      icon: Download,
      run: () => (ui.exportOpen = true)
    },
    {
      id: 'import',
      label: t('palette.commandImport'),
      group: t('palette.commands'),
      icon: Upload,
      run: () => (ui.importOpen = true)
    },
    {
      id: 'settings',
      label: t('palette.commandSettings'),
      group: t('palette.commands'),
      icon: Settings,
      run: () => void router.push('/settings')
    },
    {
      id: 'language',
      label: t('palette.commandLanguage'),
      group: t('palette.commands'),
      icon: Languages,
      run: () => settings.setLocale(settings.locale === 'fa' ? 'en' : 'fa')
    }
  ]

  for (const theme of settings.availableThemes) {
    list.push({
      id: `theme-${theme.id}`,
      label: t('palette.commandTheme', { name: theme.name[settings.locale] }),
      group: t('settings.theme'),
      icon: Palette,
      run: () => settings.setTheme(theme.id)
    })
  }

  return list
})

const itemRows = computed<PaletteRow[]>(() =>
  vault.activeItems.map((item) => ({
    id: `item-${item.id}`,
    label: item.data.title || t('common.empty'),
    group: t(`types.${item.type}`),
    icon: SearchCode,
    run: async () => {
      ui.select(item.id)
      const password = (item.data as Record<string, unknown>).password
      if (typeof password === 'string' && password) {
        await copy(password, t('item.password'))
        await vault.markUsed(item.id)
      }
    }
  }))
)

const rows = computed<PaletteRow[]>(() => {
  const term = normalizeForSearch(query.value)
  const all = [...itemRows.value, ...commands.value]
  if (!term) return all.slice(0, 30)
  return all
    .filter((row) => normalizeForSearch(row.label).includes(term))
    .slice(0, 30)
})

function move(delta: number) {
  if (rows.value.length === 0) return
  activeIndex.value = (activeIndex.value + delta + rows.value.length) % rows.value.length
}

function run(row: PaletteRow) {
  ui.paletteOpen = false
  row.run()
}

function runActive() {
  const row = rows.value[activeIndex.value]
  if (row) run(row)
}

watch(
  () => ui.paletteOpen,
  async (open) => {
    if (!open) return
    query.value = ''
    activeIndex.value = 0
    await nextTick()
    field.value?.focus()
  }
)

watch(query, () => (activeIndex.value = 0))

// Keeps eslint quiet about an unused import while documenting intent: the
// palette is the Command-K surface.
const paletteIcon = Command
void paletteIcon
void auth
</script>
