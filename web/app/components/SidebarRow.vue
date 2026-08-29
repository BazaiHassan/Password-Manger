<template>
  <li>
    <button
      type="button"
      :class="[
        'flex w-full items-center gap-2 rounded-[var(--radius-control)] px-2 py-1.5',
        'text-start text-[13px] transition-colors duration-[var(--duration-fast)]',
        active ? 'bg-brand text-on-brand' : 'text-secondary hover:bg-hover hover:text-primary',
        dragOver ? 'ring-2 ring-brand' : ''
      ]"
      :style="{ paddingInlineStart: `${8 + depth * 14}px` }"
      :draggable="draggable"
      @click="$emit('select')"
      @contextmenu.prevent="$emit('context', $event)"
      @dragstart="onDragStart"
      @dragover="onDragOver"
      @dragleave="dragOver = false"
      @drop="onDrop"
    >
      <component :is="icon" v-if="icon" :size="14" class="shrink-0" />
      <span
        v-else-if="dotColor"
        class="size-2.5 shrink-0 rounded-full"
        :style="{ backgroundColor: `var(--tag-${dotColor})` }"
      />
      <span class="min-w-0 flex-1 truncate bidi-auto">{{ label }}</span>
      <span v-if="count !== undefined && count > 0" class="shrink-0 text-[11px] opacity-70">
        {{ formattedCount }}
      </span>
    </button>
  </li>
</template>

<script setup lang="ts">
import type { Component } from 'vue'

import { FOLDER_DRAG_TYPE, ITEM_DRAG_TYPE } from '~/lib/drag'

const props = withDefaults(
  defineProps<{
    label: string
    icon?: Component
    dotColor?: string
    active?: boolean
    count?: number
    depth?: number
    /** Accepts item drops (a folder row). */
    dropTarget?: boolean
    /** Can itself be dragged onto another folder. */
    draggable?: boolean
    dragId?: string
  }>(),
  { active: false, depth: 0, dropTarget: false, draggable: false }
)

const emit = defineEmits<{
  select: []
  context: [MouseEvent]
  dropItems: [string[]]
  dropFolder: [string]
}>()

const { count: formatCount } = useFormat()
const formattedCount = computed(() => (props.count === undefined ? '' : formatCount(props.count)))

const dragOver = ref(false)

function onDragStart(event: DragEvent) {
  if (!props.draggable || !props.dragId) return
  event.dataTransfer?.setData(FOLDER_DRAG_TYPE, props.dragId)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onDragOver(event: DragEvent) {
  if (!props.dropTarget) return
  const types = event.dataTransfer?.types ?? []
  if (!types.includes(ITEM_DRAG_TYPE) && !types.includes(FOLDER_DRAG_TYPE)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dragOver.value = true
}

function onDrop(event: DragEvent) {
  if (!props.dropTarget) return
  event.preventDefault()
  dragOver.value = false

  const items = event.dataTransfer?.getData(ITEM_DRAG_TYPE)
  if (items) return emit('dropItems', JSON.parse(items) as string[])

  const folder = event.dataTransfer?.getData(FOLDER_DRAG_TYPE)
  // A folder dropped on itself is a no-op, not an error.
  if (folder && folder !== props.dragId) emit('dropFolder', folder)
}
</script>
