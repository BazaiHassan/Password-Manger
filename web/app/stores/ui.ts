/**
 * Transient interface state: toasts, overlays, selection, active filter.
 *
 * Nothing here is persisted and nothing here holds vault content beyond the
 * ids of what is currently selected.
 */

import { defineStore } from 'pinia'

import type { ItemType } from '~/lib/item'

export type FilterKind =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'type'; type: ItemType }
  | { kind: 'folder'; id: string }
  | { kind: 'tag'; id: string }
  | { kind: 'trash' }
  | { kind: 'smart'; id: 'weak' | 'reused' | 'old' | 'noTwoFactor' }

export interface Toast {
  id: number
  messageKey: string
  params: Record<string, unknown>
  tone: 'neutral' | 'success' | 'danger'
}

let nextToastId = 1

export const useUiStore = defineStore('ui', {
  state: () => ({
    filter: { kind: 'all' } as FilterKind,
    query: '',
    selectedIds: [] as string[],
    anchorId: null as string | null,
    paletteOpen: false,
    generatorOpen: false,
    healthOpen: false,
    importOpen: false,
    exportOpen: false,
    shortcutsOpen: false,
    editing: false,
    creatingType: null as ItemType | null,
    /** null when closed; `id` absent means "create". */
    folderEditor: null as { id?: string; parentId: string | null } | null,
    tagEditor: null as { id?: string } | null,
    toasts: [] as Toast[],
    lockWarningSeconds: null as number | null
  }),

  getters: {
    selectedId: (state) => state.selectedIds[state.selectedIds.length - 1] ?? null,
    anyOverlayOpen: (state) =>
      state.paletteOpen ||
      state.generatorOpen ||
      state.healthOpen ||
      state.importOpen ||
      state.exportOpen ||
      state.shortcutsOpen
  },

  actions: {
    setFilter(filter: FilterKind) {
      this.filter = filter
      this.selectedIds = []
      this.editing = false
    },

    select(id: string) {
      this.selectedIds = [id]
      this.anchorId = id
      this.editing = false
    },

    toggleSelection(id: string) {
      const index = this.selectedIds.indexOf(id)
      if (index >= 0) this.selectedIds.splice(index, 1)
      else this.selectedIds.push(id)
      this.anchorId = id
    },

    selectRange(ids: string[]) {
      this.selectedIds = ids
    },

    clearSelection() {
      this.selectedIds = []
      this.anchorId = null
    },

    closeOverlays() {
      this.folderEditor = null
      this.tagEditor = null
      this.paletteOpen = false
      this.generatorOpen = false
      this.healthOpen = false
      this.importOpen = false
      this.exportOpen = false
      this.shortcutsOpen = false
    },

    toast(messageKey: string, params: Record<string, unknown> = {}, tone: Toast['tone'] = 'neutral') {
      const toast: Toast = { id: nextToastId++, messageKey, params, tone }
      this.toasts.push(toast)
      setTimeout(() => this.dismissToast(toast.id), 2600)
    },

    dismissToast(id: number) {
      this.toasts = this.toasts.filter((toast) => toast.id !== id)
    }
  }
})
