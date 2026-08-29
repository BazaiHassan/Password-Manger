/**
 * Password and passphrase generation.
 *
 * Randomness comes from `crypto.getRandomValues` only. `Math.random` is not
 * used anywhere in this file, and the rejection sampling below keeps the
 * distribution uniform rather than biasing toward the start of the alphabet.
 */

import { EN_WORDS, FA_WORDS } from './wordlists'

const UPPERCASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const LOWERCASE = 'abcdefghijklmnopqrstuvwxyz'
const DIGITS = '0123456789'
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.?'
const AMBIGUOUS = new Set(['I', 'l', '1', 'O', '0', 'o', 'B', '8', 'S', '5', 'Z', '2'])

export interface PasswordOptions {
  length: number
  uppercase: boolean
  lowercase: boolean
  digits: boolean
  symbols: boolean
  avoidAmbiguous: boolean
}

export interface PassphraseOptions {
  words: number
  separator: string
  wordlist: 'en' | 'fa'
  capitalize: boolean
  includeNumber: boolean
}

export const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  length: 20,
  uppercase: true,
  lowercase: true,
  digits: true,
  symbols: true,
  avoidAmbiguous: true
}

export const DEFAULT_PASSPHRASE_OPTIONS: PassphraseOptions = {
  words: 6,
  separator: '-',
  wordlist: 'en',
  capitalize: true,
  includeNumber: true
}

/** Uniform integer in [0, max) with rejection sampling — no modulo bias. */
export function randomInt(max: number): number {
  if (max <= 0) throw new Error('max must be positive')
  const limit = Math.floor(0xffffffff / max) * max
  const buffer = new Uint32Array(1)
  let value = 0
  do {
    crypto.getRandomValues(buffer)
    value = buffer[0]!
  } while (value >= limit)
  return value % max
}

export function pick<T>(items: readonly T[]): T {
  return items[randomInt(items.length)]!
}

export function buildAlphabet(options: PasswordOptions): string {
  let alphabet = ''
  if (options.uppercase) alphabet += UPPERCASE
  if (options.lowercase) alphabet += LOWERCASE
  if (options.digits) alphabet += DIGITS
  if (options.symbols) alphabet += SYMBOLS
  if (options.avoidAmbiguous) {
    alphabet = [...alphabet].filter((character) => !AMBIGUOUS.has(character)).join('')
  }
  return alphabet
}

export function generatePassword(options: PasswordOptions): string {
  const alphabet = buildAlphabet(options)
  if (alphabet.length === 0) {
    throw new Error('At least one character set must be enabled')
  }
  return Array.from({ length: options.length }, () => pick([...alphabet])).join('')
}

export function generatePassphrase(options: PassphraseOptions): string {
  const words = options.wordlist === 'fa' ? FA_WORDS : EN_WORDS
  const chosen = Array.from({ length: options.words }, () => {
    const word = pick(words)
    return options.capitalize && options.wordlist === 'en'
      ? word.charAt(0).toUpperCase() + word.slice(1)
      : word
  })
  if (options.includeNumber) {
    chosen[randomInt(chosen.length)] += String(randomInt(100))
  }
  return chosen.join(options.separator)
}

/** Shannon entropy of the generator's own choices, in bits. */
export function passwordEntropyBits(options: PasswordOptions): number {
  const alphabet = buildAlphabet(options)
  return alphabet.length === 0 ? 0 : options.length * Math.log2(alphabet.length)
}

export function passphraseEntropyBits(options: PassphraseOptions): number {
  const words = options.wordlist === 'fa' ? FA_WORDS : EN_WORDS
  return options.words * Math.log2(words.length) + (options.includeNumber ? Math.log2(100) : 0)
}
