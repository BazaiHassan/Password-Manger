/**
 * Global keyboard shortcuts.
 *
 * Bindings are matched on `event.code` — the physical key — not `event.key`.
 * With a Persian keyboard layout the character produced by the K key is not
 * "k", so a `key`-based binding would silently stop working in Persian while
 * appearing fine in English.
 */

import { useUiStore } from '~/stores/ui'

export interface ShortcutContext {
  lock: () => void
  newItem: () => void
  copyPassword: () => void
  copyUsername: () => void
  focusSearch: () => void
  openSettings: () => void
  moveSelection: (delta: number) => void
}

const isMac = () =>
  typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)

/** True when the platform's "command" modifier is held. */
function primaryModifier(event: KeyboardEvent): boolean {
  return isMac() ? event.metaKey : event.ctrlKey
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
  )
}

export function useShortcuts(context: ShortcutContext) {
  const ui = useUiStore()

  function onKeydown(event: KeyboardEvent) {
    if (event.code === 'Escape') {
      if (ui.anyOverlayOpen) {
        ui.closeOverlays()
        event.preventDefault()
      } else if (ui.editing) {
        ui.editing = false
        event.preventDefault()
      }
      return
    }

    if (!primaryModifier(event)) {
      if (isTypingTarget(event.target)) return
      if (event.code === 'ArrowDown') {
        context.moveSelection(1)
        event.preventDefault()
      } else if (event.code === 'ArrowUp') {
        context.moveSelection(-1)
        event.preventDefault()
      }
      return
    }

    switch (event.code) {
      case 'KeyK':
        ui.paletteOpen = !ui.paletteOpen
        event.preventDefault()
        break
      case 'KeyF':
        context.focusSearch()
        event.preventDefault()
        break
      case 'KeyN':
        context.newItem()
        event.preventDefault()
        break
      case 'KeyL':
        context.lock()
        event.preventDefault()
        break
      case 'KeyC':
        // Never steal a real text selection: only act as "copy password"
        // when the user is not selecting anything.
        if (isTypingTarget(event.target) || window.getSelection()?.toString()) return
        if (event.shiftKey) context.copyUsername()
        else context.copyPassword()
        event.preventDefault()
        break
      case 'Comma':
        context.openSettings()
        event.preventDefault()
        break
      case 'Slash':
        if (event.shiftKey) {
          ui.shortcutsOpen = !ui.shortcutsOpen
          event.preventDefault()
        }
        break
      default:
        break
    }
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

  return { isMac }
}
