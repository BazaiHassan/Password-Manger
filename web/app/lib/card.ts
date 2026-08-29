/**
 * Payment card helpers: brand detection from the leading digits and grouping
 * for display.
 *
 * Iranian cards are covered as well: every Shetab card is a 16-digit PAN
 * whose first six digits identify the issuing bank, and those BINs are not in
 * the international ranges.
 */

export type CardBrand =
  | 'visa'
  | 'mastercard'
  | 'amex'
  | 'discover'
  | 'jcb'
  | 'unionpay'
  | 'shetab'
  | 'unknown'

/** First six digits of the common Iranian issuers. */
const SHETAB_BINS: Record<string, string> = {
  '603799': 'Bank Melli',
  '589210': 'Bank Sepah',
  '627648': 'Bank Tosee Saderat',
  '627961': 'Bank Sanat o Madan',
  '603770': 'Bank Keshavarzi',
  '628023': 'Bank Maskan',
  '627760': 'Post Bank',
  '502908': 'Tosee Taavon',
  '627412': 'Eghtesad Novin',
  '622106': 'Bank Parsian',
  '502229': 'Pasargad',
  '627488': 'Karafarin',
  '621986': 'Bank Saman',
  '639346': 'Bank Sina',
  '639607': 'Bank Sarmaye',
  '502806': 'Shahr',
  '502938': 'Dey',
  '603769': 'Bank Saderat',
  '610433': 'Bank Mellat',
  '627353': 'Bank Tejarat',
  '589463': 'Bank Refah',
  '627381': 'Ansar',
  '639370': 'Mehr Eqtesad'
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '')
}

export function detectBrand(cardNumber: string): CardBrand {
  const digits = digitsOnly(cardNumber)
  if (digits.length < 4) return 'unknown'
  if (SHETAB_BINS[digits.slice(0, 6)]) return 'shetab'
  if (/^4/.test(digits)) return 'visa'
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'mastercard'
  if (/^3[47]/.test(digits)) return 'amex'
  if (/^(6011|65|64[4-9])/.test(digits)) return 'discover'
  if (/^35/.test(digits)) return 'jcb'
  if (/^62/.test(digits)) return 'unionpay'
  return 'unknown'
}

export function issuerName(cardNumber: string): string | null {
  return SHETAB_BINS[digitsOnly(cardNumber).slice(0, 6)] ?? null
}

/** Groups a PAN for reading: 4-4-4-4, or 4-6-5 for Amex. */
export function formatCardNumber(cardNumber: string): string {
  const digits = digitsOnly(cardNumber)
  const groups = detectBrand(digits) === 'amex' ? [4, 6, 5] : [4, 4, 4, 4]

  const parts: string[] = []
  let index = 0
  for (const size of groups) {
    if (index >= digits.length) break
    parts.push(digits.slice(index, index + size))
    index += size
  }
  if (index < digits.length) parts.push(digits.slice(index))
  return parts.join(' ')
}

/** Masked form for lists: only the last four digits survive. */
export function maskCardNumber(cardNumber: string): string {
  const digits = digitsOnly(cardNumber)
  if (digits.length <= 4) return digits
  return `•••• •••• •••• ${digits.slice(-4)}`
}

/** Luhn check — catches a mistyped digit before it is saved. */
export function isPlausibleCardNumber(cardNumber: string): boolean {
  const digits = digitsOnly(cardNumber)
  if (digits.length < 12 || digits.length > 19) return false

  let sum = 0
  let double = false
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let value = Number(digits[index])
    if (double) {
      value *= 2
      if (value > 9) value -= 9
    }
    sum += value
    double = !double
  }
  return sum % 10 === 0
}

/** `MM/YY` in the past, or within the next 60 days. */
export function expiryStatus(expiry: string): 'valid' | 'expiring' | 'expired' {
  const match = /^(\d{1,2})\s*\/\s*(\d{2,4})$/.exec(expiry.trim())
  if (!match) return 'valid'

  const month = Number(match[1])
  const rawYear = Number(match[2])
  const year = rawYear < 100 ? 2000 + rawYear : rawYear
  const endOfMonth = new Date(year, month, 1)
  const now = new Date()

  if (endOfMonth <= now) return 'expired'
  const days = (endOfMonth.getTime() - now.getTime()) / 86_400_000
  return days <= 60 ? 'expiring' : 'valid'
}
