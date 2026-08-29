<template>
  <SheetModal
    :open="ui.tagEditor !== null"
    :title="ui.tagEditor?.id ? $t('common.rename') : $t('nav.newTag')"
    @close="ui.tagEditor = null"
  >
    <form class="flex flex-col gap-4" @submit.prevent="save">
      <BaseInput v-model="name" :label="$t('item.title')" required autofocus />

      <div class="flex flex-col gap-2">
        <span class="text-[13px] font-medium text-secondary">{{ $t('settings.accent') }}</span>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="swatch in COLORS"
            :key="swatch"
            type="button"
            :aria-label="$t(`settings.accents.${swatch}`)"
            :class="[
              'size-7 rounded-full border-2 transition-transform duration-[var(--duration-fast)]',
              color === swatch ? 'scale-110 border-primary' : 'border-transparent'
            ]"
            :style="{ backgroundColor: `var(--tag-${swatch})` }"
            @click="color = swatch"
          />
        </div>
      </div>

      <div class="flex gap-2">
        <BaseButton type="submit" variant="primary" :loading="busy" :disabled="!name.trim()">
          {{ $t('common.save') }}
        </BaseButton>
        <BaseButton variant="ghost" @click="ui.tagEditor = null">{{ $t('common.cancel') }}</BaseButton>
        <BaseButton v-if="ui.tagEditor?.id" variant="danger" class="ms-auto" @click="remove">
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

// Matches the CHECK constraint on the tags table.
const COLORS = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'gray'] as const

const name = ref('')
const color = ref<string>('blue')
const busy = ref(false)

watch(
  () => ui.tagEditor,
  (editor) => {
    if (!editor) return
    const existing = editor.id ? vault.tagById(editor.id) : undefined
    name.value = existing?.name ?? ''
    color.value = existing?.color ?? 'blue'
  },
  { immediate: true }
)

async function save() {
  busy.value = true
  try {
    const editor = ui.tagEditor
    if (!editor) return
    if (editor.id) await vault.updateTag(editor.id, name.value.trim(), color.value)
    else await vault.createTag(name.value.trim(), color.value)
    ui.tagEditor = null
  } finally {
    busy.value = false
  }
}

async function remove() {
  const editor = ui.tagEditor
  if (!editor?.id) return
  await vault.deleteTag(editor.id)
  ui.tagEditor = null
  if (ui.filter.kind === 'tag' && ui.filter.id === editor.id) ui.setFilter({ kind: 'all' })
}
</script>
