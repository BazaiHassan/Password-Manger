/**
 * The unlocked vault.
 *
 * The vault key lives here and nowhere else: a plain module-level variable in
 * this store, never persisted, never serialised into Pinia devtools state,
 * and imported as a non-extractable `CryptoKey` so page script cannot read
 * its bytes even during an XSS. Locking clears it and drops every decrypted
 * item from memory.
 */

import { defineStore } from 'pinia'

import { apiRequest } from '~/lib/api'
import { decryptJson, encryptJson } from '~/lib/crypto/cipher'
import {
  ITEM_TYPES,
  emptyItemData,
  type ItemData,
  type ItemType
} from '~/lib/item'

/**
 * Deliberately outside the reactive state: reactive proxies end up in
 * devtools snapshots and in any future persistence plugin. This binding is
 * the single place the key exists.
 */
let vaultKey: CryptoKey | null = null

export interface VaultItem {
  id: string
  type: ItemType
  folderId: string | null
  tagIds: string[]
  createdAt: string
  updatedAt: string
  deletedAt: string | null
  data: ItemData
  /** True when the blob failed to open — shown as an error row, not dropped. */
  corrupted: boolean
}

export interface VaultFolder {
  id: string
  parentId: string | null
  name: string
  position: number
}

export interface VaultTag {
  id: string
  name: string
  color: string
}

interface ApiItem {
  id: string
  type: ItemType
  folderId: string | null
  encryptedData: string
  tagIds: string[]
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

interface ApiFolder {
  id: string
  encryptedName: string
  parentId: string | null
  position: number
  createdAt: string
  updatedAt: string
}

interface ApiTag {
  id: string
  encryptedName: string
  color: string
  createdAt: string
  updatedAt: string
}

export const useVaultStore = defineStore('vault', {
  state: () => ({
    unlocked: false,
    loading: false,
    items: [] as VaultItem[],
    folders: [] as VaultFolder[],
    tags: [] as VaultTag[]
  }),

  getters: {
    activeItems: (state) => state.items.filter((item) => item.deletedAt === null),
    trashedItems: (state) => state.items.filter((item) => item.deletedAt !== null),
    itemById: (state) => (id: string) => state.items.find((item) => item.id === id),
    folderById: (state) => (id: string) => state.folders.find((folder) => folder.id === id),
    tagById: (state) => (id: string) => state.tags.find((tag) => tag.id === id)
  },

  actions: {
    setKey(key: CryptoKey) {
      vaultKey = key
      this.unlocked = true
    },

    requireKey(): CryptoKey {
      if (!vaultKey) throw new Error('Vault is locked')
      return vaultKey
    },

    /** Drops the key and every decrypted value. Called by auto-lock and sign-out. */
    lock() {
      vaultKey = null
      this.unlocked = false
      this.items = []
      this.folders = []
      this.tags = []
    },

    async load() {
      const key = this.requireKey()
      this.loading = true
      try {
        const [itemsResponse, folders, tags] = await Promise.all([
          apiRequest<{ items: ApiItem[]; serverTime: string }>('/api/items'),
          apiRequest<ApiFolder[]>('/api/folders'),
          apiRequest<ApiTag[]>('/api/tags')
        ])

        this.folders = await Promise.all(
          folders.map(async (folder) => ({
            id: folder.id,
            parentId: folder.parentId,
            position: folder.position,
            name: await this.openName(key, folder.encryptedName, folder.id)
          }))
        )

        this.tags = await Promise.all(
          tags.map(async (tag) => ({
            id: tag.id,
            color: tag.color,
            name: await this.openName(key, tag.encryptedName, tag.id)
          }))
        )

        this.items = await Promise.all(
          itemsResponse.items.map(async (item) => this.openItem(key, item))
        )
      } finally {
        this.loading = false
      }
    },

    async openName(key: CryptoKey, envelope: string, id: string): Promise<string> {
      try {
        return await decryptJson<string>(key, envelope, id)
      } catch {
        return ''
      }
    },

    async openItem(key: CryptoKey, item: ApiItem): Promise<VaultItem> {
      const shell = {
        id: item.id,
        type: ITEM_TYPES.includes(item.type) ? item.type : 'note',
        folderId: item.folderId,
        tagIds: item.tagIds,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        deletedAt: item.deletedAt
      }
      try {
        return {
          ...shell,
          data: await decryptJson<ItemData>(key, item.encryptedData, item.id),
          corrupted: false
        }
      } catch {
        return { ...shell, data: emptyItemData(shell.type), corrupted: true }
      }
    },

    async createItem(
      type: ItemType,
      data: ItemData,
      folderId: string | null = null,
      tagIds: string[] = []
    ): Promise<VaultItem> {
      const key = this.requireKey()
      // The id is generated here because it is the associated data for this
      // item's own ciphertext: it has to exist before encryption.
      const id = crypto.randomUUID()
      const created = await apiRequest<ApiItem>('/api/items', {
        method: 'POST',
        body: {
          id,
          type,
          folderId,
          tagIds,
          encryptedData: await encryptJson(key, data, id)
        }
      })
      const item = await this.openItem(key, created)
      this.items.unshift(item)
      return item
    },

    async updateItem(id: string, data: ItemData): Promise<void> {
      const key = this.requireKey()
      const updated = await apiRequest<ApiItem>(`/api/items/${id}`, {
        method: 'PUT',
        body: { encryptedData: await encryptJson(key, data, id) }
      })
      this.replaceItem(await this.openItem(key, updated))
    },

    async setItemFolder(id: string, folderId: string | null): Promise<void> {
      const key = this.requireKey()
      const updated = await apiRequest<ApiItem>(`/api/items/${id}`, {
        method: 'PUT',
        body: { folderId }
      })
      this.replaceItem(await this.openItem(key, updated))
    },

    async setItemTags(id: string, tagIds: string[]): Promise<void> {
      const key = this.requireKey()
      const updated = await apiRequest<ApiItem>(`/api/items/${id}`, {
        method: 'PUT',
        body: { tagIds }
      })
      this.replaceItem(await this.openItem(key, updated))
    },

    replaceItem(item: VaultItem) {
      const index = this.items.findIndex((candidate) => candidate.id === item.id)
      if (index >= 0) this.items.splice(index, 1, item)
      else this.items.unshift(item)
    },

    async deleteItem(id: string): Promise<void> {
      await apiRequest(`/api/items/${id}`, { method: 'DELETE' })
      const item = this.items.find((candidate) => candidate.id === id)
      if (item) item.deletedAt = new Date().toISOString()
    },

    async restoreItem(id: string): Promise<void> {
      const key = this.requireKey()
      const restored = await apiRequest<ApiItem>(`/api/items/${id}/restore`, {
        method: 'POST'
      })
      this.replaceItem(await this.openItem(key, restored))
    },

    async purgeItem(id: string): Promise<void> {
      await apiRequest(`/api/items/${id}/purge`, { method: 'DELETE' })
      this.items = this.items.filter((item) => item.id !== id)
    },

    async emptyTrash(): Promise<void> {
      for (const item of [...this.trashedItems]) {
        await this.purgeItem(item.id)
      }
    },

    async createFolder(name: string, parentId: string | null = null): Promise<VaultFolder> {
      const key = this.requireKey()
      const id = crypto.randomUUID()
      const created = await apiRequest<ApiFolder>('/api/folders', {
        method: 'POST',
        body: {
          id,
          parentId,
          position: this.folders.length,
          encryptedName: await encryptJson(key, name, id)
        }
      })
      const folder = {
        id: created.id,
        parentId: created.parentId,
        position: created.position,
        name
      }
      this.folders.push(folder)
      return folder
    },

    async renameFolder(id: string, name: string): Promise<void> {
      const key = this.requireKey()
      await apiRequest(`/api/folders/${id}`, {
        method: 'PUT',
        body: { encryptedName: await encryptJson(key, name, id) }
      })
      const folder = this.folders.find((candidate) => candidate.id === id)
      if (folder) folder.name = name
    },

    async moveFolder(id: string, parentId: string | null): Promise<void> {
      await apiRequest(`/api/folders/${id}`, { method: 'PUT', body: { parentId } })
      const folder = this.folders.find((candidate) => candidate.id === id)
      if (folder) folder.parentId = parentId
    },

    async deleteFolder(id: string): Promise<void> {
      await apiRequest(`/api/folders/${id}`, { method: 'DELETE' })
      this.folders = this.folders.filter((folder) => folder.id !== id)
      for (const item of this.items) {
        if (item.folderId === id) item.folderId = null
      }
    },

    async createTag(name: string, color: string): Promise<VaultTag> {
      const key = this.requireKey()
      const id = crypto.randomUUID()
      const created = await apiRequest<ApiTag>('/api/tags', {
        method: 'POST',
        body: { id, color, encryptedName: await encryptJson(key, name, id) }
      })
      const tag = { id: created.id, color: created.color, name }
      this.tags.push(tag)
      return tag
    },

    async updateTag(id: string, name: string, color: string): Promise<void> {
      const key = this.requireKey()
      await apiRequest(`/api/tags/${id}`, {
        method: 'PUT',
        body: { color, encryptedName: await encryptJson(key, name, id) }
      })
      const tag = this.tags.find((candidate) => candidate.id === id)
      if (tag) {
        tag.name = name
        tag.color = color
      }
    },

    async deleteTag(id: string): Promise<void> {
      await apiRequest(`/api/tags/${id}`, { method: 'DELETE' })
      this.tags = this.tags.filter((tag) => tag.id !== id)
      for (const item of this.items) {
        item.tagIds = item.tagIds.filter((tagId) => tagId !== id)
      }
    },

    /**
     * Bulk import in a single request.
     *
     * Rows are encrypted here, then handed to /api/import, which inserts
     * them in one transaction and skips ids it already has. Doing this as one
     * call rather than a POST per row makes the operation atomic, bounds it
     * server-side, and removes any chance of a partially-applied import.
     */
    async importItems(
      entries: Array<{ type: ItemType; data: ItemData }>
    ): Promise<{ created: number; skipped: number }> {
      if (entries.length === 0) return { created: 0, skipped: 0 }
      const key = this.requireKey()

      const items = await Promise.all(
        entries.map(async (entry) => {
          // The id is the associated data for this row's own ciphertext, so
          // it has to be decided before encryption.
          const id = crypto.randomUUID()
          return {
            id,
            type: entry.type,
            folderId: null,
            tagIds: [],
            encryptedData: await encryptJson(key, entry.data, id)
          }
        })
      )

      const result = await apiRequest<{
        foldersCreated: number
        tagsCreated: number
        itemsCreated: number
        skipped: number
      }>('/api/import', { method: 'POST', body: { folders: [], tags: [], items } })

      // Re-read rather than patching the store by hand: the server decides
      // what was actually inserted.
      await this.load()
      return { created: result.itemsCreated, skipped: result.skipped }
    },

    /** Applies one folder to a whole selection. */
    async setItemsFolder(ids: string[], folderId: string | null): Promise<void> {
      for (const id of ids) await this.setItemFolder(id, folderId)
    },

    /** Adds a tag to every item in a selection, leaving existing tags alone. */
    async addTagToItems(ids: string[], tagId: string): Promise<void> {
      for (const id of ids) {
        const item = this.itemById(id)
        if (!item || item.tagIds.includes(tagId)) continue
        await this.setItemTags(id, [...item.tagIds, tagId])
      }
    },

    async deleteItems(ids: string[]): Promise<void> {
      for (const id of ids) await this.deleteItem(id)
    },

    /** Records a use locally; the counter lives inside the ciphertext. */
    async markUsed(id: string): Promise<void> {
      const item = this.itemById(id)
      if (!item || item.corrupted) return
      const data = {
        ...item.data,
        lastUsedAt: new Date().toISOString(),
        useCount: (item.data.useCount ?? 0) + 1
      }
      await this.updateItem(id, data)
    }
  }
})
