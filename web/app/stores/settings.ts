/**
 * User preferences.
 *
 * These are not secret — a theme choice and a language are safe in
 * localStorage, and keeping them there is what lets the inline boot script
 * apply the theme before the first paint. No key, token or vault content is
 * ever written here.
 */

import { defineStore } from 'pinia'

import { ACCENTS, THEMES, type AccentName } from '~/lib/themes.generated'

export const STORAGE_KEY = 'pm.settings'

export type ThemeId = 'system' | string
export type LocaleCode = 'en' | 'fa'
export type SortField = 'title' | 'updated' | 'created' | 'lastUsed' | 'usage'

export interface SettingsState {
  theme: ThemeId
  accent: AccentName
  locale: LocaleCode
  persianDigits: boolean
  autoLockMinutes: number
  lockOnBlur: boolean
  clipboardSeconds: number
  sidebarWidth: number
  listWidth: number
  sidebarCollapsed: boolean
  sortField: SortField
  sortAscending: boolean
}

function defaultLocale(): LocaleCode {
  if (typeof navigator === 'undefined') return 'en'
  return navigator.language?.toLowerCase().startsWith('fa') ? 'fa' : 'en'
}

function defaults(): SettingsState {
  return {
    theme: 'system',
    accent: 'blue',
    locale: defaultLocale(),
    persianDigits: false,
    autoLockMinutes: 5,
    lockOnBlur: true,
    clipboardSeconds: 30,
    sidebarWidth: 240,
    listWidth: 352,
    sidebarCollapsed: false,
    sortField: 'updated',
    sortAscending: false
  }
}

const DARK_THEME_IDS = new Set(
  THEMES.filter((theme) => theme.base === 'dark').map((theme) => theme.id)
)

export const useSettingsStore = defineStore('settings', {
  state: (): SettingsState => defaults(),

  getters: {
    availableThemes: () => THEMES,
    availableAccents: () => ACCENTS,
    isRtl: (state) => state.locale === 'fa',
    direction: (state): 'rtl' | 'ltr' => (state.locale === 'fa' ? 'rtl' : 'ltr'),
    resolvedBase(state): 'light' | 'dark' {
      if (state.theme !== 'system') {
        return DARK_THEME_IDS.has(state.theme) ? 'dark' : 'light'
      }
      if (typeof window === 'undefined') return 'light'
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    }
  },

  actions: {
    load() {
      if (typeof localStorage === 'undefined') return
      try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
        this.$patch({ ...defaults(), ...stored })
      } catch {
        this.$patch(defaults())
      }
    },

    persist() {
      if (typeof localStorage === 'undefined') return
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.$state))
      } catch {
        // A full or disabled storage is not worth interrupting the user over.
      }
    },

    apply() {
      if (typeof document === 'undefined') return
      const root = document.documentElement
      root.setAttribute('data-theme', this.theme)
      root.setAttribute('data-accent', this.accent)
      root.setAttribute('data-base', this.resolvedBase)
      root.setAttribute('lang', this.locale)
      root.setAttribute('dir', this.direction)
      this.persist()
    },

    setTheme(theme: ThemeId) {
      this.theme = theme
      this.apply()
    },

    setAccent(accent: AccentName) {
      this.accent = accent
      this.apply()
    },

    setLocale(locale: LocaleCode) {
      this.locale = locale
      this.apply()
    },

    reset() {
      this.$patch(defaults())
      this.apply()
    }
  }
})
