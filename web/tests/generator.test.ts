// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PASSWORD_OPTIONS,
  buildAlphabet,
  generatePassphrase,
  generatePassword,
  passphraseEntropyBits,
  passwordEntropyBits,
  randomInt
} from '../app/lib/generator'
import { EN_WORDS, FA_WORDS } from '../app/lib/wordlists'

describe('password generator', () => {
  it('honours the requested length', () => {
    for (const length of [8, 20, 64]) {
      expect(generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length })).toHaveLength(length)
    }
  })

  it('never repeats a password across many draws', () => {
    const seen = new Set(
      Array.from({ length: 500 }, () => generatePassword(DEFAULT_PASSWORD_OPTIONS))
    )
    expect(seen.size).toBe(500)
  })

  it('only uses characters from the selected sets', () => {
    const options = {
      ...DEFAULT_PASSWORD_OPTIONS,
      symbols: false,
      digits: false,
      uppercase: false
    }
    const alphabet = new Set(buildAlphabet(options))
    for (const character of generatePassword({ ...options, length: 200 })) {
      expect(alphabet.has(character)).toBe(true)
    }
  })

  it('drops look-alike characters when asked', () => {
    const password = generatePassword({
      ...DEFAULT_PASSWORD_OPTIONS,
      length: 500,
      avoidAmbiguous: true
    })
    for (const confusing of ['l', '1', 'O', '0', 'I']) {
      expect(password).not.toContain(confusing)
    }
  })

  it('refuses to generate with no character set enabled', () => {
    expect(() =>
      generatePassword({
        length: 20,
        uppercase: false,
        lowercase: false,
        digits: false,
        symbols: false,
        avoidAmbiguous: false
      })
    ).toThrow()
  })

  it('reports entropy that matches the alphabet size', () => {
    const options = { ...DEFAULT_PASSWORD_OPTIONS, length: 20 }
    const expected = 20 * Math.log2(buildAlphabet(options).length)
    expect(passwordEntropyBits(options)).toBeCloseTo(expected, 6)
  })
})

describe('randomInt', () => {
  it('stays inside the requested range', () => {
    for (let index = 0; index < 2000; index += 1) {
      const value = randomInt(7)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(7)
    }
  })

  it('covers every value without obvious bias', () => {
    const counts = new Array(10).fill(0)
    for (let index = 0; index < 20_000; index += 1) counts[randomInt(10)] += 1
    // Rejection sampling should keep every bucket near 2000.
    for (const count of counts) {
      expect(count).toBeGreaterThan(1600)
      expect(count).toBeLessThan(2400)
    }
  })
})

describe('passphrase generator', () => {
  it('produces the requested number of words', () => {
    const phrase = generatePassphrase({
      ...DEFAULT_PASSPHRASE_OPTIONS,
      words: 6,
      includeNumber: false
    })
    expect(phrase.split('-')).toHaveLength(6)
  })

  it('builds Persian passphrases from the Persian list', () => {
    const phrase = generatePassphrase({
      ...DEFAULT_PASSPHRASE_OPTIONS,
      wordlist: 'fa',
      includeNumber: false,
      words: 4
    })
    for (const word of phrase.split('-')) {
      expect(FA_WORDS).toContain(word)
    }
  })

  it('keeps both word lists large enough to be worth using', () => {
    expect(EN_WORDS.length).toBeGreaterThan(1000)
    expect(FA_WORDS.length).toBeGreaterThan(400)
    expect(
      passphraseEntropyBits({ ...DEFAULT_PASSPHRASE_OPTIONS, wordlist: 'fa' })
    ).toBeGreaterThan(50)
  })

  it('has no duplicate entries, which would skew the entropy claim', () => {
    expect(new Set(EN_WORDS).size).toBe(EN_WORDS.length)
    expect(new Set(FA_WORDS).size).toBe(FA_WORDS.length)
  })
})
