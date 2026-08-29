/**
 * Text normalisation for Persian search.
 *
 * Persian text arrives with Arabic look-alikes (ي/ی, ك/ک), optional
 * diacritics, zero-width non-joiners and either digit set. Without folding
 * all of that away, searching for "کارت" fails to find "كارت" and the user
 * concludes search is broken.
 */

const ARABIC_TO_PERSIAN: Record<string, string> = {
  'ي': 'ی', // ARABIC YEH -> FARSI YEH
  'ى': 'ی', // ALEF MAKSURA -> FARSI YEH
  'ك': 'ک', // ARABIC KAF -> KEHEH
  'ة': 'ه', // TEH MARBUTA -> HEH
  'أ': 'ا',
  'إ': 'ا',
  'آ': 'ا',
  'ؤ': 'و',
  'ئ': 'ی'
}

/** Combining marks: fatha, kasra, damma, shadda, sukun, tanwin, superscript alef. */
const DIACRITICS = /[ً-ْٰـ]/g

/** Zero-width non-joiner and friends behave as spaces for matching. */
const ZERO_WIDTH = /[​-‏‪-‮⁦-⁩]/g

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

export function toLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (digit) => {
    const persian = PERSIAN_DIGITS.indexOf(digit)
    if (persian >= 0) return String(persian)
    return String(ARABIC_DIGITS.indexOf(digit))
  })
}

export function toPersianDigits(value: string): string {
  return value.replace(/[0-9]/g, (digit) => PERSIAN_DIGITS[Number(digit)]!)
}

/**
 * Folds a string into its searchable form: one spelling of each letter, no
 * diacritics, Latin digits, collapsed whitespace, lower case.
 */
export function normalizeForSearch(value: string): string {
  let result = value.normalize('NFKC')
  result = result.replace(DIACRITICS, '')
  result = result.replace(ZERO_WIDTH, ' ')
  result = result.replace(/[يىكةأإآؤئ]/g,
    (character) => ARABIC_TO_PERSIAN[character] ?? character)
  result = toLatinDigits(result)
  return result.toLowerCase().replace(/\s+/g, ' ').trim()
}
