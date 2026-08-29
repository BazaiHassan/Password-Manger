/**
 * Client-side fuzzy search over decrypted items.
 *
 * The server holds only ciphertext, so search cannot happen there. Everything
 * below runs on data already in memory.
 *
 * Text is normalised first — ی/ي, ک/ك, diacritics, zero-width joiners and
 * both digit sets are folded — so a Persian query matches regardless of which
 * keyboard produced the stored text.
 */

import Fuse from 'fuse.js'

import { normalizeForSearch } from '~/lib/normalize'
import type { VaultItem } from '~/stores/vault'

interface Indexed {
  id: string
  title: string
  subtitle: string
  extra: string
}

export interface SearchHit {
  id: string
  score: number
}

function indexable(item: VaultItem): Indexed {
  const data = item.data as Record<string, unknown>
  const values: string[] = []
  for (const [key, value] of Object.entries(data)) {
    // Secrets are searchable by the user's own choice of title, not by their
    // content: indexing a password would put it in a plain string cache.
    if (['password', 'cvv', 'privateKey', 'seedPhrase', 'apiSecret', 'totpSecret'].includes(key)) {
      continue
    }
    if (typeof value === 'string') values.push(value)
    else if (Array.isArray(value)) values.push(value.filter((entry) => typeof entry === 'string').join(' '))
  }

  return {
    id: item.id,
    title: normalizeForSearch(String(data.title ?? '')),
    subtitle: normalizeForSearch(String(data.username ?? data.ssid ?? data.fullName ?? '')),
    extra: normalizeForSearch(values.join(' '))
  }
}

export function useSearch(items: Ref<VaultItem[]>, query: Ref<string>) {
  const index = computed(() => items.value.map(indexable))

  const fuse = computed(
    () =>
      new Fuse(index.value, {
        includeScore: true,
        threshold: 0.38,
        ignoreLocation: true,
        keys: [
          { name: 'title', weight: 3 },
          { name: 'subtitle', weight: 2 },
          { name: 'extra', weight: 1 }
        ]
      })
  )

  const results = computed<VaultItem[]>(() => {
    const term = normalizeForSearch(query.value)
    if (!term) return items.value

    const ranked = fuse.value.search(term)
    const order = new Map(ranked.map((hit, position) => [hit.item.id, position]))
    return items.value
      .filter((item) => order.has(item.id))
      .sort((first, second) => order.get(first.id)! - order.get(second.id)!)
  })

  return { results }
}

/** Splits a label so a matched run can be highlighted in the list. */
export function highlightSegments(text: string, query: string): Array<{ text: string; match: boolean }> {
  const term = normalizeForSearch(query)
  if (!term) return [{ text, match: false }]

  const haystack = normalizeForSearch(text)
  const at = haystack.indexOf(term)
  // Normalisation can change length, so only highlight when the folded and
  // raw strings still line up; otherwise show the label unmarked.
  if (at < 0 || haystack.length !== text.length) return [{ text, match: false }]

  return [
    { text: text.slice(0, at), match: false },
    { text: text.slice(at, at + term.length), match: true },
    { text: text.slice(at + term.length), match: false }
  ].filter((segment) => segment.text.length > 0)
}
