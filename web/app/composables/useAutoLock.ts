/**
 * Auto-lock.
 *
 * Locking means dropping the vault key and every decrypted item from memory,
 * not merely hiding the UI: after it fires, the items genuinely cannot be
 * read again without the master password.
 *
 * Three triggers: inactivity, the tab going to the background, and the page
 * being unloaded.
 */

import { useAuthStore } from '~/stores/auth'
import { useSettingsStore } from '~/stores/settings'
import { useUiStore } from '~/stores/ui'
import { useVaultStore } from '~/stores/vault'

const ACTIVITY_EVENTS = [
  'pointerdown',
  'keydown',
  'wheel',
  'touchstart',
  'focus'
] as const

/** How long before the lock the user is warned. */
const WARNING_SECONDS = 20

export function useAutoLock() {
  const settings = useSettingsStore()
  const vault = useVaultStore()
  const auth = useAuthStore()
  const ui = useUiStore()
  const router = useRouter()

  let deadline = 0
  let ticker: ReturnType<typeof setInterval> | null = null

  function lockNow() {
    if (!vault.unlocked) return
    vault.lock()
    ui.closeOverlays()
    ui.clearSelection()
    ui.lockWarningSeconds = null
    void router.push('/unlock')
  }

  function extend() {
    deadline = Date.now() + settings.autoLockMinutes * 60_000
    ui.lockWarningSeconds = null
  }

  function tick() {
    if (!vault.unlocked || !auth.signedIn) return
    const remaining = Math.ceil((deadline - Date.now()) / 1000)
    if (remaining <= 0) {
      lockNow()
      return
    }
    ui.lockWarningSeconds = remaining <= WARNING_SECONDS ? remaining : null
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden' && settings.lockOnBlur) lockNow()
  }

  // The listeners are attached unconditionally rather than only when the
  // session is already restored. `auth.signedIn` is still false at mount —
  // restoring the session is an async call the page makes afterwards — so
  // gating on it here left the inactivity timer permanently disarmed.
  onMounted(() => {
    extend()
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, extend, { passive: true })
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    // Closing the tab tears down the page, so the key is gone regardless;
    // this makes the intent explicit rather than relying on that.
    window.addEventListener('pagehide', lockNow)
    ticker = setInterval(tick, 1000)
  })

  // Unlocking restarts the countdown from now, not from whenever the page
  // happened to load.
  watch(
    () => vault.unlocked,
    (unlocked) => {
      if (unlocked) extend()
    }
  )

  onBeforeUnmount(() => {
    for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, extend)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pagehide', lockNow)
    if (ticker) clearInterval(ticker)
  })

  return { lockNow, extend }
}
