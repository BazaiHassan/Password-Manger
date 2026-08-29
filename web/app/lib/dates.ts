/**
 * Date formatting.
 *
 * Persian uses the Jalali calendar through `Intl.DateTimeFormat` with the
 * `fa-IR-u-ca-persian` locale — no conversion code of our own, and no
 * calendar library to keep in sync.
 */

export type Locale = 'en' | 'fa'

const LOCALE_TAG: Record<Locale, string> = {
  en: 'en-US',
  fa: 'fa-IR-u-ca-persian'
}

/**
 * `fa-IR` renders Persian digits by default. That is a user preference here,
 * not a property of the calendar, so the numbering system is chosen
 * explicitly rather than inherited from the locale.
 */
function numberingSystem(persianDigits: boolean): 'arabext' | 'latn' {
  return persianDigits ? 'arabext' : 'latn'
}

export function formatDate(
  value: string | Date | null,
  locale: Locale,
  persianDigits = false
): string {
  if (!value) return ''
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    numberingSystem: numberingSystem(persianDigits)
  }).format(date)
}

export function formatDateTime(
  value: string | Date | null,
  locale: Locale,
  persianDigits = false
): string {
  if (!value) return ''
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], {
    dateStyle: 'medium',
    timeStyle: 'short',
    numberingSystem: numberingSystem(persianDigits)
  }).format(date)
}

export interface RelativeParts {
  key:
    | 'time.justNow'
    | 'time.minutesAgo'
    | 'time.hoursAgo'
    | 'time.daysAgo'
    | 'time.monthsAgo'
    | 'time.yearsAgo'
  count: number
}

/**
 * Breaks an elapsed time into a translation key and a count, so the wording
 * comes from the locale files rather than from this module.
 */
export function relativeParts(value: string | Date, now = new Date()): RelativeParts {
  const date = typeof value === 'string' ? new Date(value) : value
  const seconds = Math.max(0, (now.getTime() - date.getTime()) / 1000)

  if (seconds < 60) return { key: 'time.justNow', count: 0 }
  if (seconds < 3600) return { key: 'time.minutesAgo', count: Math.floor(seconds / 60) }
  if (seconds < 86_400) return { key: 'time.hoursAgo', count: Math.floor(seconds / 3600) }
  if (seconds < 2_592_000) return { key: 'time.daysAgo', count: Math.floor(seconds / 86_400) }
  if (seconds < 31_536_000) {
    return { key: 'time.monthsAgo', count: Math.floor(seconds / 2_592_000) }
  }
  return { key: 'time.yearsAgo', count: Math.floor(seconds / 31_536_000) }
}

/** ISO date (yyyy-mm-dd) for `<input type="date">`, which is locale-neutral. */
export function toInputDate(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}
