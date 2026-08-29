<template>
  <SheetModal
    :open="ui.folderEditor !== null"
    :title="ui.folderEditor?.id ? $t('common.rename') : $t('nav.newFolder')"
    @close="ui.folderEditor = null"
  >
    <form class="flex flex-col gap-4" @submit.prevent="save">
      <BaseInput v-model="name" :label="$t('item.title')" required autofocus />

      <label class="flex flex-col gap-1.5">
        <span class="text-[13px] font-medium text-secondary">{{ $t('item.folder') }}</span>
        <select
          v-model="parentId"
          class="rounded-[var(--radius-control)] border border-subtle bg-surface px-2.5 py-1.5 text-sm text-primary"
        >
          <option value="">{{ $t('item.noFolder') }}</option>
          <option v-for="folder in candidates" :key="folder.id" :value="folder.id">
            {{ folder.name }}
          </option>
        </select>
      </label>

      <div class="flex gap-2">
        <BaseButton type="submit" variant="primary" :loading="busy" :disabled="!name.trim()">
          {{ $t('common.save') }}
        </BaseButton>
        <BaseButton variant="ghost" @click="ui.folderEditor = null">
          {{ $t('common.cancel') }}
        </BaseButton>
        <BaseButton
          v-if="ui.folderEditor?.id"
          variant="danger"
          class="ms-auto"
          @click="remove"
        >
          {{ $t('common.delete') }}
        </BaseButton>
      </div>
    </form>
  </SheetModal>
</template>

<script setup lang="ts">
import { useUiStore } from '~/stores/ui'
import { useVaultStore } from '~/stores/vault'

const ui = useUiStore()
const vault = useVaultStore()

const name = ref('')
const parentId = ref('')
const busy = ref(false)

// A folder cannot be its own ancestor, so it is not offered as a parent.
const candidates = computed(() =>
  vault.folders.filter((folder) => folder.id !== ui.folderEditor?.id)
)

watch(
  () => ui.folderEditor,
  (editor) => {
    if (!editor) return
    const existing = editor.id ? vault.folderById(editor.id) : undefined
    name.value = existing?.name ?? ''
    parentId.value = existing?.parentId ?? editor.parentId ?? ''
  },
  { immediate: true }
)

async function save() {
  busy.value = true
  try {
    const editor = ui.folderEditor
    if (!editor) return
    if (editor.id) {
      await vault.renameFolder(editor.id, name.value.trim())
      await vault.moveFolder(editor.id, parentId.value || null)
    } else {
      await vault.createFolder(name.value.trim(), parentId.value || null)
    }
    ui.folderEditor = null
  } finally {
    busy.value = false
  }
}

async function remove() {
  const editor = ui.folderEditor
  if (!editor?.id) return
  await vault.deleteFolder(editor.id)
  ui.folderEditor = null
  if (ui.filter.kind === 'folder' && ui.filter.id === editor.id) {
    ui.setFilter({ kind: 'all' })
  }
}
</script>
