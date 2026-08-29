/**
 * Locale-aware formatting of numbers and dates.
 *
 * Persian digits are opt-in and apply only to prose: counts, dates, relative
 * times. Secrets — passwords, card numbers, IBANs, one-time codes — always
 * render in Latin digits, because a password shown as ۱۲۳ is a password the
 * user will retype wrong.
 */

import { formatDate, formatDateTime, relativeParts, type Locale } from '~/lib/dates'
import { toPersianDigits } from '~/lib/normalize'
import { useSettingsStore } from '~/stores/settings'

export function useFormat() {
  const settings = useSettingsStore()
  const { t } = useI18n()

  const locale = computed<Locale>(() => settings.locale)

  /** Applies Persian digits when the user asked for them. Prose only. */
  function digits(value: string | number): string {
    const text = String(value)
    return settings.locale === 'fa' && settings.persianDigits
      ? toPersianDigits(text)
      : text
  }

  const persianDigits = computed(
    () => settings.locale === 'fa' && settings.persianDigits
  )

  function count(value: number): string {
    return new Intl.NumberFormat(locale.value === 'fa' ? 'fa-IR' : 'en-US', {
      numberingSystem: persianDigits.value ? 'arabext' : 'latn'
    }).format(value)
  }

  function date(value: string | Date | null): string {
    return formatDate(value, locale.value, persianDigits.value)
  }

  function dateTime(value: string | Date | null): string {
    return formatDateTime(value, locale.value, persianDigits.value)
  }

  function relative(value: string | Date | null): string {
    if (!value) return t('common.never')
    const parts = relativeParts(value)
    return parts.key === 'time.justNow'
      ? t(parts.key)
      : t(parts.key, { count: digits(parts.count) })
  }

  return { digits, count, date, dateTime, relative, locale }
}
