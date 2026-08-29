/**
 * Every theme has to be readable, not just pretty.
 *
 * Each text/background pair a component can actually produce is checked
 * against the WCAG AA ratio for normal text (4.5:1). Purely decorative
 * separators (`border-subtle`) are not covered by 1.4.11 and are checked only
 * for being distinguishable from the surface they sit on.
 */

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { composite, contrastRatioRgb, parseHex, type Rgb } from '../app/lib/contrast'

const THEMES_DIR = join(import.meta.dirname, '..', 'themes')

interface Theme {
  id: string
  name: { en: string; fa: string }
  base: 'light' | 'dark'
  tokens: Record<string, string>
}

const themes: Theme[] = readdirSync(THEMES_DIR)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(THEMES_DIR, name), 'utf8')) as Theme)

const AA_NORMAL_TEXT = 4.5
const SEPARATOR_MINIMUM = 1.2

const TEXT_PAIRS: Array<[string, string]> = [
  ['text-primary', 'bg-app'],
  ['text-primary', 'bg-surface'],
  ['text-primary', 'bg-elevated'],
  ['text-primary', 'bg-sidebar'],
  ['text-primary', 'bg-hover'],
  ['text-secondary', 'bg-app'],
  ['text-secondary', 'bg-surface'],
  ['text-secondary', 'bg-elevated'],
  ['text-tertiary', 'bg-app'],
  ['text-tertiary', 'bg-surface'],
  ['accent', 'bg-app'],
  ['accent', 'bg-surface'],
  ['accent-contrast', 'accent'],
  ['success', 'bg-surface'],
  ['warning', 'bg-surface'],
  ['danger', 'bg-surface'],
  ['danger', 'bg-app']
]

function resolve(theme: Theme, token: string): Rgb {
  const raw = theme.tokens[token]
  if (!raw) throw new Error(`Theme ${theme.id} has no token ${token}`)
  const colour = parseHex(raw)
  // Translucent surfaces sit on top of the app background.
  return colour.a < 1 ? composite(colour, parseHex(theme.tokens['bg-app']!)) : colour
}

describe('theme tokens', () => {
  it('finds every theme file', () => {
    expect(themes.length).toBeGreaterThanOrEqual(8)
    expect(themes.map((theme) => theme.id).sort()).toEqual([
      'dark',
      'high-contrast',
      'light',
      'midnight',
      'nord',
      'sepia',
      'solarized-dark',
      'solarized-light'
    ])
  })

  it.each(themes.map((theme) => [theme.id, theme] as const))(
    '%s declares a Persian and an English name',
    (_id, theme) => {
      expect(theme.name.en.length).toBeGreaterThan(0)
      expect(theme.name.fa.length).toBeGreaterThan(0)
      expect(['light', 'dark']).toContain(theme.base)
    }
  )

  describe.each(themes.map((theme) => [theme.id, theme] as const))(
    '%s passes WCAG AA',
    (_id, theme) => {
      it.each(TEXT_PAIRS)('%s on %s', (foreground, background) => {
        const ratio = contrastRatioRgb(
          resolve(theme, foreground),
          resolve(theme, background)
        )
        expect(
          Number(ratio.toFixed(2)),
          `${theme.id}: ${foreground} on ${background}`
        ).toBeGreaterThanOrEqual(AA_NORMAL_TEXT)
      })

      it('keeps separators visible against the surface', () => {
        const ratio = contrastRatioRgb(
          resolve(theme, 'border-subtle'),
          resolve(theme, 'bg-surface')
        )
        expect(Number(ratio.toFixed(2))).toBeGreaterThanOrEqual(SEPARATOR_MINIMUM)
      })
    }
  )
})
