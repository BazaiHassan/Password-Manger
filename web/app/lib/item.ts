/**
 * The shape of a decrypted item.
 *
 * All of this lives inside the encrypted blob — including the title and the
 * favourite flag, which the server therefore cannot see or sort on. Sorting,
 * filtering and search all happen in the browser on decrypted data.
 */

export const ITEM_TYPES = [
  'login',
  'card',
  'note',
  'identity',
  'api_key',
  'ssh_key',
  'wifi',
  'document',
  'crypto_wallet'
] as const

export type ItemType = (typeof ITEM_TYPES)[number]

export type CustomFieldType = 'text' | 'hidden' | 'boolean' | 'date' | 'linked'

export interface CustomField {
  name: string
  type: CustomFieldType
  value: string
}

/** Fields every item type carries. */
export interface BaseItemData {
  title: string
  notes: string
  favorite: boolean
  customFields: CustomField[]
  /** Usage stats stay inside the ciphertext so the server cannot profile use. */
  lastUsedAt: string | null
  useCount: number
  /** When the secret itself last changed, for the health dashboard. */
  secretUpdatedAt: string | null
}

export interface LoginData extends BaseItemData {
  username: string
  password: string
  urls: string[]
  totpSecret: string
  expiresAt: string
}

export interface CardData extends BaseItemData {
  cardNumber: string
  cardHolder: string
  cvv: string
  expiresAt: string
  iban: string
  accountNumber: string
}

export interface NoteData extends BaseItemData {}

export interface IdentityData extends BaseItemData {
  fullName: string
  nationalId: string
  passportNumber: string
  address: string
  phone: string
}

export interface ApiKeyData extends BaseItemData {
  apiKeyValue: string
  apiSecret: string
  endpoint: string
  environment: string
}

export interface SshKeyData extends BaseItemData {
  publicKey: string
  privateKey: string
  passphrase: string
  fingerprint: string
}

export interface WifiData extends BaseItemData {
  ssid: string
  password: string
  security: string
}

export interface DocumentData extends BaseItemData {
  documentNumber: string
  issuedAt: string
  expiresAt: string
}

export interface CryptoWalletData extends BaseItemData {
  walletAddress: string
  seedPhrase: string
  passphrase: string
}

export type ItemData =
  | LoginData
  | CardData
  | NoteData
  | IdentityData
  | ApiKeyData
  | SshKeyData
  | WifiData
  | DocumentData
  | CryptoWalletData

/** How one field is rendered and how it should be treated. */
export interface FieldSpec {
  key: string
  labelKey: string
  kind:
    | 'text'
    | 'secret'
    | 'multiline'
    | 'url-list'
    | 'totp'
    | 'date'
    | 'card-number'
    | 'seed'
    | 'select'
  /**
   * Force left-to-right, monospace rendering. Set for anything the user has
   * to read character by character: passwords, keys, card and account
   * numbers, codes.
   */
  ltr?: boolean
  options?: string[]
}

export const TYPE_FIELDS: Record<ItemType, FieldSpec[]> = {
  login: [
    { key: 'username', labelKey: 'item.username', kind: 'text' },
    { key: 'password', labelKey: 'item.password', kind: 'secret', ltr: true },
    { key: 'urls', labelKey: 'item.urls', kind: 'url-list', ltr: true },
    { key: 'totpSecret', labelKey: 'item.totp', kind: 'totp', ltr: true },
    { key: 'expiresAt', labelKey: 'item.expiresAt', kind: 'date' }
  ],
  card: [
    { key: 'cardNumber', labelKey: 'item.cardNumber', kind: 'card-number', ltr: true },
    { key: 'cardHolder', labelKey: 'item.cardHolder', kind: 'text' },
    { key: 'cvv', labelKey: 'item.cvv', kind: 'secret', ltr: true },
    { key: 'expiresAt', labelKey: 'item.expiresAt', kind: 'text', ltr: true },
    { key: 'iban', labelKey: 'item.iban', kind: 'text', ltr: true },
    { key: 'accountNumber', labelKey: 'item.accountNumber', kind: 'text', ltr: true }
  ],
  note: [],
  identity: [
    { key: 'fullName', labelKey: 'item.fullName', kind: 'text' },
    { key: 'nationalId', labelKey: 'item.nationalId', kind: 'text', ltr: true },
    { key: 'passportNumber', labelKey: 'item.passportNumber', kind: 'text', ltr: true },
    { key: 'address', labelKey: 'item.address', kind: 'multiline' },
    { key: 'phone', labelKey: 'item.phone', kind: 'text', ltr: true }
  ],
  api_key: [
    { key: 'apiKeyValue', labelKey: 'item.apiKeyValue', kind: 'secret', ltr: true },
    { key: 'apiSecret', labelKey: 'item.apiSecret', kind: 'secret', ltr: true },
    { key: 'endpoint', labelKey: 'item.endpoint', kind: 'text', ltr: true },
    {
      key: 'environment',
      labelKey: 'item.environment',
      kind: 'select',
      options: ['production', 'staging', 'development', 'local']
    }
  ],
  ssh_key: [
    { key: 'publicKey', labelKey: 'item.publicKey', kind: 'multiline', ltr: true },
    { key: 'privateKey', labelKey: 'item.privateKey', kind: 'secret', ltr: true },
    { key: 'passphrase', labelKey: 'item.passphrase', kind: 'secret', ltr: true },
    { key: 'fingerprint', labelKey: 'item.fingerprint', kind: 'text', ltr: true }
  ],
  wifi: [
    { key: 'ssid', labelKey: 'item.ssid', kind: 'text' },
    { key: 'password', labelKey: 'item.password', kind: 'secret', ltr: true },
    {
      key: 'security',
      labelKey: 'item.security',
      kind: 'select',
      options: ['WPA', 'WPA2', 'WPA3', 'WEP', 'nopass']
    }
  ],
  document: [
    { key: 'documentNumber', labelKey: 'item.documentNumber', kind: 'text', ltr: true },
    { key: 'issuedAt', labelKey: 'item.issuedAt', kind: 'date' },
    { key: 'expiresAt', labelKey: 'item.expiresAt', kind: 'date' }
  ],
  crypto_wallet: [
    { key: 'walletAddress', labelKey: 'item.walletAddress', kind: 'text', ltr: true },
    { key: 'seedPhrase', labelKey: 'item.seedPhrase', kind: 'seed', ltr: true },
    { key: 'passphrase', labelKey: 'item.passphrase', kind: 'secret', ltr: true }
  ]
}

/** The field a "copy password" shortcut acts on, per type. */
export const PRIMARY_SECRET_FIELD: Record<ItemType, string | null> = {
  login: 'password',
  card: 'cardNumber',
  note: null,
  identity: 'nationalId',
  api_key: 'apiKeyValue',
  ssh_key: 'privateKey',
  wifi: 'password',
  document: 'documentNumber',
  crypto_wallet: 'walletAddress'
}

export const PRIMARY_IDENTIFIER_FIELD: Record<ItemType, string | null> = {
  login: 'username',
  card: 'cardHolder',
  note: null,
  identity: 'fullName',
  api_key: 'endpoint',
  ssh_key: 'fingerprint',
  wifi: 'ssid',
  document: 'documentNumber',
  crypto_wallet: 'walletAddress'
}

export function emptyItemData(type: ItemType): ItemData {
  const base: BaseItemData = {
    title: '',
    notes: '',
    favorite: false,
    customFields: [],
    lastUsedAt: null,
    useCount: 0,
    secretUpdatedAt: null
  }
  const extras: Record<string, unknown> = {}
  for (const field of TYPE_FIELDS[type]) {
    extras[field.key] = field.kind === 'url-list' ? [] : ''
  }
  return { ...base, ...extras } as ItemData
}
