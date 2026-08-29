/**
 * Password health, computed in the browser over already-decrypted items.
 *
 * No request leaves the page: there is no "have I been pwned" lookup, because
 * that would break the offline guarantee. What can be judged locally —
 * weakness, reuse, age, missing second factor — is judged here.
 */

import type { ItemType } from './item'
import { scorePassword } from './strength'

export interface HealthInput {
  id: string
  type: ItemType
  title: string
  password: string
  hasTotp: boolean
  secretUpdatedAt: string | null
}

export interface HealthReport {
  weak: string[]
  reused: string[]
  old: string[]
  withoutTwoFactor: string[]
  /** 0–100, where 100 means nothing flagged. */
  score: number
  total: number
}

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000
const WEAK_SCORE_THRESHOLD = 2

export function analyseVault(items: HealthInput[], now = new Date()): HealthReport {
  const withPasswords = items.filter((item) => item.password.length > 0)

  const weak = withPasswords
    .filter((item) => scorePassword(item.password, [item.title]).score < WEAK_SCORE_THRESHOLD)
    .map((item) => item.id)

  const seen = new Map<string, string[]>()
  for (const item of withPasswords) {
    const bucket = seen.get(item.password) ?? []
    bucket.push(item.id)
    seen.set(item.password, bucket)
  }
  const reused = [...seen.values()].filter((ids) => ids.length > 1).flat()

  const old = withPasswords
    .filter((item) => {
      if (!item.secretUpdatedAt) return false
      return now.getTime() - new Date(item.secretUpdatedAt).getTime() > ONE_YEAR_MS
    })
    .map((item) => item.id)

  const withoutTwoFactor = items
    .filter((item) => item.type === 'login' && item.password.length > 0 && !item.hasTotp)
    .map((item) => item.id)

  const flagged = new Set([...weak, ...reused, ...old])
  const total = withPasswords.length
  const score = total === 0 ? 100 : Math.round(((total - flagged.size) / total) * 100)

  return { weak, reused, old, withoutTwoFactor, score, total }
}
