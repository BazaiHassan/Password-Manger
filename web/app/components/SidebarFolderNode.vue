<template>
  <SidebarRow
    :label="folder.name || $t('item.noFolder')"
    :icon="Folder"
    :depth="depth"
    :active="ui.filter.kind === 'folder' && ui.filter.id === folder.id"
    :count="itemCount"
    drop-target
    draggable
    :drag-id="folder.id"
    @select="ui.setFilter({ kind: 'folder', id: folder.id })"
    @context="ui.folderEditor = { id: folder.id, parentId: folder.parentId }"
    @drop-items="(ids) => vault.setItemsFolder(ids, folder.id)"
    @drop-folder="(id) => vault.moveFolder(id, folder.id)"
  />
  <SidebarFolderNode
    v-for="child in children"
    :key="child.id"
    :folder="child"
    :depth="depth + 1"
  />
</template>

<script setup lang="ts">
import { Folder } from '@lucide/vue'

import { useUiStore } from '~/stores/ui'
import { useVaultStore, type VaultFolder } from '~/stores/vault'

const props = defineProps<{ folder: VaultFolder; depth: number }>()

const vault = useVaultStore()
const ui = useUiStore()

const children = computed(() =>
  vault.folders.filter((candidate) => candidate.parentId === props.folder.id)
)

const itemCount = computed(
  () => vault.activeItems.filter((item) => item.folderId === props.folder.id).length
)
</script>
