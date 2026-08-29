/**
 * Import parsers.
 *
 * Every one of these runs in the browser: the file is read with FileReader,
 * parsed here, and each row is encrypted before it is sent. The plaintext of
 * an exported password file never touches the network.
 */

import Papa from 'papaparse'

import { emptyItemData, type ItemData, type ItemType } from '~/lib/item'

export type ImportSource =
  | 'vault'
  | 'bitwarden'
  | 'onepassword'
  | 'lastpass'
  | 'keepass'
  | 'chrome'

export interface ParsedRow {
  type: ItemType
  title: string
  username: string
  password: string
  urls: string[]
  notes: string
  totpSecret: string
  folder: string
}

function emptyRow(): ParsedRow {
  return {
    type: 'login',
    title: '',
    username: '',
    password: '',
    urls: [],
    notes: '',
    totpSecret: '',
    folder: ''
  }
}

function parseCsv(text: string): Array<Record<string, string>> {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim().toLowerCase()
  })
  return result.data.filter((row) => Object.values(row).some((value) => value?.trim()))
}

/**
 * Splits a URL column into individual addresses.
 *
 * Only newlines separate: a comma is legal inside a query string
 * (`?ids=1,2`), and splitting on it turned one working address into two
 * broken ones. Sources that genuinely pack several URLs into one field say
 * so with `multiUrl`.
 */
function splitUrls(value: string | undefined, multiUrl: boolean): string[] {
  if (!value) return []
  const separator = multiUrl ? /[\n,]/ : /\n/
  return value
    .split(separator)
    .map((url) => url.trim())
    .filter(Boolean)
}

/**
 * Chrome exports Android app credentials as
 * `android://<base64 signature hash>@com.example.app/`, which is unreadable
 * as a title. The package name is the useful part.
 */
const ANDROID_CREDENTIAL = /^android:\/\/[^@]*@([^/]+)\/?$/

function readableTitle(title: string, urls: string[]): string {
  const android = ANDROID_CREDENTIAL.exec(title)
  if (android) return android[1]!

  if (title) return title

  const first = urls[0] ?? ''
  const androidUrl = ANDROID_CREDENTIAL.exec(first)
  if (androidUrl) return androidUrl[1]!
  try {
    return new URL(first).hostname
  } catch {
    return first
  }
}

type ColumnMap = Record<keyof ParsedRow, string[]>

/** Sources whose URL column can hold more than one address. */
const MULTI_URL_SOURCES = new Set<ImportSource>(['onepassword', 'bitwarden'])

/** Column names each tool uses, in priority order. */
const COLUMN_MAP: Record<Exclude<ImportSource, 'vault'>, ColumnMap> = {
  bitwarden: {
    type: ['type'],
    title: ['name'],
    username: ['login_username'],
    password: ['login_password'],
    urls: ['login_uri'],
    notes: ['notes'],
    totpSecret: ['login_totp'],
    folder: ['folder']
  },
  onepassword: {
    type: ['type'],
    title: ['title'],
    username: ['username'],
    password: ['password'],
    urls: ['url', 'urls'],
    notes: ['notes'],
    totpSecret: ['otpauth', 'one-time password'],
    folder: ['vault']
  },
  lastpass: {
    type: [],
    title: ['name'],
    username: ['username'],
    password: ['password'],
    urls: ['url'],
    notes: ['extra'],
    totpSecret: ['totp'],
    folder: ['grouping']
  },
  keepass: {
    type: [],
    title: ['title', 'account'],
    username: ['username', 'login name'],
    password: ['password'],
    urls: ['url', 'web site'],
    notes: ['notes', 'comments'],
    totpSecret: ['totp'],
    folder: ['group']
  },
  // Chrome and Edge both export `name,url,username,password,note`. Older
  // builds omit the note column, and some locales spell it `notes`; both are
  // accepted. Firefox's own export uses `url,username,password`, which this
  // map also covers.
  chrome: {
    type: [],
    title: ['name'],
    username: ['username'],
    password: ['password'],
    urls: ['url'],
    notes: ['note', 'notes'],
    totpSecret: [],
    folder: []
  }
}

const BITWARDEN_TYPE: Record<string, ItemType> = {
  login: 'login',
  card: 'card',
  note: 'note',
  securenote: 'note',
  identity: 'identity'
}

function pick(row: Record<string, string>, candidates: string[]): string {
  for (const candidate of candidates) {
    const value = row[candidate]
    if (value?.trim()) return value.trim()
  }
  return ''
}

export function parseDelimited(text: string, source: Exclude<ImportSource, 'vault'>): ParsedRow[] {
  const map = COLUMN_MAP[source]
  const multiUrl = MULTI_URL_SOURCES.has(source)

  return parseCsv(text).map((raw) => {
    const row = emptyRow()
    row.username = pick(raw, map.username)
    row.password = pick(raw, map.password)
    row.urls = splitUrls(pick(raw, map.urls), multiUrl)
    row.notes = pick(raw, map.notes)
    row.totpSecret = pick(raw, map.totpSecret)
    row.folder = pick(raw, map.folder)
    row.title = readableTitle(pick(raw, map.title), row.urls)

    // A saved site with a blank password is still a login: the browser
    // remembered the address and the username. Filing it as a note would
    // drop both, because a note has nowhere to put them.
    const declared = pick(raw, map.type).toLowerCase()
    const looksLikeLogin = Boolean(row.password || row.username || row.urls.length)
    row.type = BITWARDEN_TYPE[declared] ?? (looksLikeLogin ? 'login' : 'note')
    return row
  })
}

/** A row's identity for duplicate detection: same account at same address. */
export function rowFingerprint(row: {
  username: string
  urls: string[]
  title: string
}): string {
  const host = (() => {
    const first = row.urls[0] ?? ''
    const android = ANDROID_CREDENTIAL.exec(first)
    if (android) return android[1]!.toLowerCase()
    try {
      return new URL(first).hostname.toLowerCase().replace(/^www\./, '')
    } catch {
      return first.toLowerCase()
    }
  })()

  return `${row.username.trim().toLowerCase()}@${host || row.title.trim().toLowerCase()}`
}

/**
 * Collapses rows that describe the same credential.
 *
 * Chrome emits one row per saved origin, so the same account often appears
 * several times in a single export.
 */
export function dedupeRows(rows: ParsedRow[]): { rows: ParsedRow[]; removed: number } {
  const seen = new Set<string>()
  const unique: ParsedRow[] = []

  for (const row of rows) {
    const key = `${rowFingerprint(row)}::${row.password}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(row)
  }
  return { rows: unique, removed: rows.length - unique.length }
}

/** Bitwarden's JSON export, which carries more structure than its CSV. */
export function parseBitwardenJson(text: string): ParsedRow[] {
  const parsed = JSON.parse(text) as {
    items?: Array<Record<string, unknown>>
    folders?: Array<{ id: string; name: string }>
  }
  const folders = new Map((parsed.folders ?? []).map((folder) => [folder.id, folder.name]))

  return (parsed.items ?? []).map((raw) => {
    const row = emptyRow()
    const login = (raw.login ?? {}) as Record<string, unknown>

    row.title = String(raw.name ?? '')
    row.notes = String(raw.notes ?? '')
    row.folder = folders.get(String(raw.folderId ?? '')) ?? ''
    row.username = String(login.username ?? '')
    row.password = String(login.password ?? '')
    row.totpSecret = String(login.totp ?? '')
    row.urls = Array.isArray(login.uris)
      ? (login.uris as Array<{ uri?: string }>).map((entry) => entry.uri ?? '').filter(Boolean)
      : []

    switch (Number(raw.type)) {
      case 3:
        row.type = 'card'
        break
      case 4:
        row.type = 'identity'
        break
      case 2:
        row.type = 'note'
        break
      default:
        row.type = 'login'
    }
    return row
  })
}

export function detectFormat(fileName: string, text: string): 'json' | 'csv' {
  if (fileName.toLowerCase().endsWith('.json')) return 'json'
  return text.trimStart().startsWith('{') ? 'json' : 'csv'
}

export function parseImport(
  fileName: string,
  text: string,
  source: ImportSource
): ParsedRow[] {
  if (source === 'vault') {
    throw new Error('Encrypted vault backups are restored, not parsed as rows')
  }
  if (detectFormat(fileName, text) === 'json' && source === 'bitwarden') {
    return parseBitwardenJson(text)
  }
  return parseDelimited(text, source)
}

/**
 * Turns a parsed row into the item payload this app stores.
 *
 * Anything the target type has no field for is preserved as a note rather
 * than dropped: an import that silently loses a username is worse than an
 * untidy one.
 */
export function toItemData(row: ParsedRow): ItemData {
  const data = emptyItemData(row.type) as unknown as Record<string, unknown>
  data.title = row.title || row.username || row.urls[0] || ''

  if (row.type === 'login') {
    data.notes = row.notes
    data.username = row.username
    data.password = row.password
    data.urls = row.urls
    data.totpSecret = row.totpSecret
    data.secretUpdatedAt = row.password ? new Date().toISOString() : null
    return data as unknown as ItemData
  }

  const carried = [
    row.notes,
    row.username && `username: ${row.username}`,
    row.password && `password: ${row.password}`,
    row.urls.length > 0 && row.urls.join('\n')
  ].filter((line): line is string => Boolean(line))

  data.notes = carried.join('\n\n')
  return data as unknown as ItemData
}
