/**
 * Both locales must expose exactly the same keys.
 *
 * A missing key does not fail loudly at runtime — vue-i18n falls back and the
 * user sees an untranslated string — so it is caught here instead.
 */

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const LOCALES_DIR = join(import.meta.dirname, '..', 'i18n', 'locales')

type Tree = { [key: string]: string | Tree }

function load(locale: string): Tree {
  return JSON.parse(readFileSync(join(LOCALES_DIR, `${locale}.json`), 'utf8')) as Tree
}

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const flat = new Map<string, string>()
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') flat.set(path, value)
    else for (const [nested, text] of flatten(value, path)) flat.set(nested, text)
  }
  return flat
}

const locales = readdirSync(LOCALES_DIR)
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.replace('.json', ''))

const en = flatten(load('en'))
const fa = flatten(load('fa'))

describe('translations', () => {
  it('ships both locales', () => {
    expect(locales.sort()).toEqual(['en', 'fa'])
  })

  it('has no key present in English but missing in Persian', () => {
    expect([...en.keys()].filter((key) => !fa.has(key))).toEqual([])
  })

  it('has no key present in Persian but missing in English', () => {
    expect([...fa.keys()].filter((key) => !en.has(key))).toEqual([])
  })

  it('leaves no empty translation', () => {
    for (const [locale, flat] of [['en', en], ['fa', fa]] as const) {
      const empty = [...flat.entries()].filter(([, value]) => value.trim() === '')
      expect(empty, `${locale} has empty values`).toEqual([])
    }
  })

  it('keeps every interpolation placeholder in both locales', () => {
    const placeholders = (value: string) =>
      [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()

    for (const [key, value] of en) {
      expect(placeholders(fa.get(key)!), `placeholders differ for ${key}`).toEqual(
        placeholders(value)
      )
    }
  })

  it('does not leave English text in the Persian file', () => {
    // Brand names are allowed; sentences are not.
    const allowed = new Set([
      'transfer.sources.bitwarden',
      'transfer.sources.onepassword',
      'transfer.sources.lastpass',
      'transfer.sources.keepass',
      'transfer.sources.chrome',
      'item.cvv'
    ])
    const suspicious = [...fa.entries()].filter(
      ([key, value]) => !allowed.has(key) && /^[\x20-\x7E]+$/.test(value)
    )
    expect(suspicious).toEqual([])
  })
})
