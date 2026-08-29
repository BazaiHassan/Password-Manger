/**
 * AES-256-GCM envelope: `v1.<base64 iv>.<base64 ciphertext+tag>`.
 *
 * Rules enforced here:
 *  - a fresh 12-byte random IV for every single encryption, never a counter;
 *  - associated data is mandatory, so a blob cannot be moved onto another
 *    row without the tag check failing;
 *  - the version prefix makes a future format change detectable rather than
 *    ambiguous.
 */

import { base64ToBytes, bytesToBase64, bytesToUtf8, randomBytes, utf8ToBytes } from './encoding'

export const ENVELOPE_VERSION = 'v1'
const IV_LENGTH = 12

export class DecryptionError extends Error {
  constructor(message = 'Decryption failed') {
    super(message)
    this.name = 'DecryptionError'
  }
}

/** Imports raw bytes as a non-extractable AES-GCM key. */
export async function importAesKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt'
  ])
}

export async function encrypt(
  key: CryptoKey,
  plaintext: string,
  associatedData: string
): Promise<string> {
  const iv = randomBytes(IV_LENGTH)
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8ToBytes(associatedData), tagLength: 128 },
    key,
    utf8ToBytes(plaintext)
  )
  return `${ENVELOPE_VERSION}.${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(sealed))}`
}

export async function decrypt(
  key: CryptoKey,
  envelope: string,
  associatedData: string
): Promise<string> {
  const parts = envelope.split('.')
  if (parts.length !== 3 || parts[0] !== ENVELOPE_VERSION) {
    throw new DecryptionError('Unrecognised ciphertext envelope')
  }

  const iv = base64ToBytes(parts[1]!)
  if (iv.length !== IV_LENGTH) {
    throw new DecryptionError('Unrecognised ciphertext envelope')
  }

  try {
    const opened = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: utf8ToBytes(associatedData), tagLength: 128 },
      key,
      base64ToBytes(parts[2]!)
    )
    return bytesToUtf8(new Uint8Array(opened))
  } catch {
    // Never surface the underlying error: it can differ between a wrong key
    // and a corrupted tag.
    throw new DecryptionError()
  }
}

export async function encryptJson(
  key: CryptoKey,
  value: unknown,
  associatedData: string
): Promise<string> {
  return encrypt(key, JSON.stringify(value), associatedData)
}

export async function decryptJson<T>(
  key: CryptoKey,
  envelope: string,
  associatedData: string
): Promise<T> {
  return JSON.parse(await decrypt(key, envelope, associatedData)) as T
}
