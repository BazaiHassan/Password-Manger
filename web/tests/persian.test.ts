// @vitest-environment node
/**
 * Persian text handling: the details that decide whether the app is usable
 * in Persian or merely translated.
 */

import { describe, expect, it } from 'vitest'

import { detectBrand, formatCardNumber, isPlausibleCardNumber, issuerName, maskCardNumber } from '../app/lib/card'
import { formatDate, relativeParts } from '../app/lib/dates'
import { normalizeForSearch, toLatinDigits, toPersianDigits } from '../app/lib/normalize'

describe('search normalisation', () => {
  it('folds Arabic yeh and kaf onto their Persian forms', () => {
    expect(normalizeForSearch('كارت بانكي')).toBe(normalizeForSearch('کارت بانکی'))
  })

  it('ignores diacritics', () => {
    expect(normalizeForSearch('کَارت')).toBe(normalizeForSearch('کارت'))
  })

  it('treats a zero-width non-joiner as a space', () => {
    expect(normalizeForSearch('می‌روم')).toBe(normalizeForSearch('می روم'))
  })

  it('folds both digit sets to Latin', () => {
    expect(normalizeForSearch('۱۲۳')).toBe('123')
    expect(normalizeForSearch('١٢٣')).toBe('123')
  })

  it('is case-insensitive for Latin text', () => {
    expect(normalizeForSearch('GitHub')).toBe(normalizeForSearch('github'))
  })

  it('round-trips digits between the two scripts', () => {
    expect(toPersianDigits('2026')).toBe('۲۰۲۶')
    expect(toLatinDigits('۲۰۲۶')).toBe('2026')
  })
})

describe('dates', () => {
  it('formats Persian dates in the Jalali calendar', () => {
    const formatted = formatDate('2026-03-21T00:00:00Z', 'fa')
    // 21 March 2026 is 1 Farvardin 1405. The year proves the calendar changed,
    // not merely the language. Digits stay Latin unless the user opts in.
    expect(formatted).toContain('1405')
    expect(formatted).toContain('فروردین')
  })

  it('formats English dates in the Gregorian calendar', () => {
    expect(formatDate('2026-03-21T00:00:00Z', 'en')).toContain('2026')
  })

  it('breaks elapsed time into a key and a count', () => {
    const now = new Date('2026-01-10T12:00:00Z')
    expect(relativeParts('2026-01-07T12:00:00Z', now)).toEqual({
      key: 'time.daysAgo',
      count: 3
    })
    expect(relativeParts('2026-01-10T11:59:30Z', now).key).toBe('time.justNow')
  })
})

describe('cards', () => {
  it('recognises Iranian issuers by BIN', () => {
    expect(detectBrand('6037991234567890')).toBe('shetab')
    expect(issuerName('6037991234567890')).toBe('Bank Melli')
    expect(issuerName('6104331234567890')).toBe('Bank Mellat')
  })

  it('recognises international brands', () => {
    expect(detectBrand('4111111111111111')).toBe('visa')
    expect(detectBrand('5555555555554444')).toBe('mastercard')
    expect(detectBrand('378282246310005')).toBe('amex')
  })

  it('groups digits for reading', () => {
    expect(formatCardNumber('6037991234567890')).toBe('6037 9912 3456 7890')
    expect(formatCardNumber('378282246310005')).toBe('3782 822463 10005')
  })

  it('masks everything but the last four digits', () => {
    expect(maskCardNumber('6037991234567890')).toBe('•••• •••• •••• 7890')
  })

  it('catches a mistyped digit with the Luhn check', () => {
    expect(isPlausibleCardNumber('4111111111111111')).toBe(true)
    expect(isPlausibleCardNumber('4111111111111112')).toBe(false)
  })
})

describe('digit preference', () => {
  it('uses Latin digits in Persian dates unless the user opts in', () => {
    expect(formatDate('2026-03-21T00:00:00Z', 'fa', false)).toContain('1405')
    expect(formatDate('2026-03-21T00:00:00Z', 'fa', true)).toContain('۱۴۰۵')
  })
})

describe('timestamps', () => {
  it('reads an API timestamp as UTC, not as local time', () => {
    // The API appends Z; without it the browser would shift the value by the
    // viewer's offset and every "x hours ago" would be wrong.
    const now = new Date('2026-08-28T23:12:00Z')
    expect(relativeParts('2026-08-28T23:10:00Z', now)).toEqual({
      key: 'time.minutesAgo',
      count: 2
    })
  })
})
