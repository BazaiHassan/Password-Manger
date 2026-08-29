// @vitest-environment node
/**
 * Chrome's password export, end to end through the parser.
 *
 * The fixture is a real Chrome CSV shape: `name,url,username,password,note`,
 * with the awkward cases that actually turn up — a comma and a quote inside a
 * password, a Persian title, an entry with no password, an Android app
 * credential, and the same credential exported twice.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  dedupeRows,
  detectFormat,
  parseImport,
  rowFingerprint,
  toItemData
} from '../app/lib/import/parsers'

const CSV = readFileSync(
  join(import.meta.dirname, 'fixtures', 'chrome-passwords.csv'),
  'utf8'
)

function parse(text = CSV) {
  return parseImport('Chrome Passwords.csv', text, 'chrome')
}

describe('Chrome CSV import', () => {
  it('reads every row', () => {
    expect(parse()).toHaveLength(6)
  })

  it('is treated as CSV regardless of the file name', () => {
    expect(detectFormat('Chrome Passwords.csv', CSV)).toBe('csv')
  })

  it('tolerates a UTF-8 byte order mark', () => {
    expect(parse('﻿' + CSV)).toHaveLength(6)
  })

  it('maps the standard columns', () => {
    const first = parse()[0]!
    expect(first).toMatchObject({
      type: 'login',
      title: 'example.com',
      username: 'alice@example.com',
      password: 'hunter2',
      urls: ['https://example.com/login']
    })
  })

  it('keeps a password containing a comma and a quote intact', () => {
    const github = parse().find((row) => row.title === 'github.com')
    expect(github?.password).toBe('pa,ss"word')
  })

  it('carries a Persian title and its note through unchanged', () => {
    const bank = parse().find((row) => row.username === 'hbazai.mellat')
    expect(bank?.title).toBe('بانک ملت')
    expect(bank?.notes).toBe('شعبه مرکزی')
  })

  it('keeps an entry that has no saved password as a login', () => {
    // Filing it as a note would throw away the username and the address.
    const row = parse().find((entry) => entry.username === 'someone@example.com')
    expect(row?.type).toBe('login')
    expect(row?.password).toBe('')
    expect(row?.urls).toEqual(['https://no-password.test/'])

    const data = toItemData(row!) as unknown as Record<string, unknown>
    expect(data.username).toBe('someone@example.com')
    expect(data.urls).toEqual(['https://no-password.test/'])
    expect(data.secretUpdatedAt).toBeNull()
  })

  it('turns an Android credential into a readable package name', () => {
    const android = parse().find((row) => row.username === 'mobileuser')
    expect(android?.title).toBe('com.example.app')
  })

  it('does not split a URL on a comma inside a query string', () => {
    // Chrome quotes such a field, so the comma survives CSV parsing and then
    // reaches the URL splitter, which must leave it alone.
    const rows = parseImport(
      'x.csv',
      'name,url,username,password,note\nshop,"https://shop.test/p?ids=1,2",bob,pw,\n',
      'chrome'
    )
    expect(rows[0]!.urls).toEqual(['https://shop.test/p?ids=1,2'])
  })

  it('merges the credential Chrome exported twice', () => {
    const { rows, removed } = dedupeRows(parse())
    expect(removed).toBe(1)
    expect(rows).toHaveLength(5)
  })

  it('gives the same fingerprint to the same account across www and bare host', () => {
    const bare = rowFingerprint({
      username: 'Alice@Example.com',
      urls: ['https://example.com/login'],
      title: ''
    })
    const www = rowFingerprint({
      username: 'alice@example.com',
      urls: ['https://www.example.com/other'],
      title: ''
    })
    expect(bare).toBe(www)
  })

  it('does not confuse two accounts on the same site', () => {
    const first = rowFingerprint({ username: 'a', urls: ['https://x.test/'], title: '' })
    const second = rowFingerprint({ username: 'b', urls: ['https://x.test/'], title: '' })
    expect(first).not.toBe(second)
  })

  it('accepts an export with no note column', () => {
    const rows = parseImport(
      'x.csv',
      'name,url,username,password\nexample.com,https://example.com/,alice,pw\n',
      'chrome'
    )
    expect(rows[0]).toMatchObject({ username: 'alice', password: 'pw', notes: '' })
  })

  it('accepts the plural "notes" spelling', () => {
    const rows = parseImport(
      'x.csv',
      'name,url,username,password,notes\nexample.com,https://example.com/,alice,pw,hello\n',
      'chrome'
    )
    expect(rows[0]!.notes).toBe('hello')
  })

  it('falls back to the host when the name column is empty', () => {
    const rows = parseImport(
      'x.csv',
      'name,url,username,password,note\n,https://fallback.test/login,alice,pw,\n',
      'chrome'
    )
    expect(rows[0]!.title).toBe('fallback.test')
  })

  it('produces items whose secrets are all inside the encrypted payload', () => {
    for (const row of parse()) {
      const data = toItemData(row) as unknown as Record<string, unknown>
      expect(typeof data.title).toBe('string')
      // Nothing from the file is silently discarded.
      if (row.username) {
        expect(JSON.stringify(data)).toContain(row.username)
      }
      if (row.password) {
        expect(JSON.stringify(data)).toContain(JSON.stringify(row.password).slice(1, -1))
      }
    }
  })
})
