/**
 * Copying secrets to the clipboard, and taking them back out again.
 *
 * The clipboard is shared with every other application, so a copied password
 * is wiped after a countdown. This is best effort by nature: a clipboard
 * manager in the operating system may already have kept a copy, and the
 * browser only lets a focused page write. Both limits are documented in the
 * README rather than papered over.
 */

import { useSettingsStore } from '~/stores/settings'
import { useUiStore } from '~/stores/ui'

const clearTimers = new Map<string, ReturnType<typeof setTimeout>>()

export function useSecretClipboard() {
  const settings = useSettingsStore()
  const ui = useUiStore()

  const secondsLeft = useState<number | null>('clipboard-countdown', () => null)
  let countdown: ReturnType<typeof setInterval> | null = null

  async function writeClipboard(value: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(value)
      return true
    } catch {
      return false
    }
  }

  function stopCountdown() {
    if (countdown) clearInterval(countdown)
    countdown = null
    secondsLeft.value = null
  }

  /**
   * Copies a value and schedules the clipboard to be cleared.
   *
   * @param label translation key naming the field, used in the toast.
   * @param sensitive false for values that are not worth wiping (a username).
   */
  async function copy(value: string, label: string, sensitive = true): Promise<void> {
    if (!value) return
    if (!(await writeClipboard(value))) return

    ui.toast('toast.copied', { field: label }, 'success')
    if (!sensitive || settings.clipboardSeconds <= 0) return

    const existing = clearTimers.get('secret')
    if (existing) clearTimeout(existing)
    stopCountdown()

    secondsLeft.value = settings.clipboardSeconds
    countdown = setInterval(() => {
      if (secondsLeft.value === null) return
      secondsLeft.value -= 1
      if (secondsLeft.value <= 0) stopCountdown()
    }, 1000)

    clearTimers.set(
      'secret',
      setTimeout(async () => {
        // Only clear what we put there: if the user copied something else in
        // the meantime, leave it alone.
        try {
          const current = await navigator.clipboard.readText()
          if (current !== value) return
        } catch {
          // Read permission is often denied; fall through and clear anyway,
          // which is the safer default for a secret.
        }
        await writeClipboard('')
        ui.toast('toast.clipboardCleared', {}, 'neutral')
        stopCountdown()
      }, settings.clipboardSeconds * 1000)
    )
  }

  onBeforeUnmount(stopCountdown)

  return { copy, secondsLeft }
}
