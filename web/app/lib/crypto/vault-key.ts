/**
 * The vault key and its envelope.
 *
 * Item ciphertext is encrypted under a random 32-byte vault key, not under
 * anything derived from the master password. The password only protects the
 * envelope around that key, so changing the password re-seals one small blob
 * instead of re-encrypting the whole vault.
 */

import { decrypt, encrypt, importAesKey } from './cipher'
import { bytesToBase64, base64ToBytes, randomBytes, wipe } from './encoding'
import { DEFAULT_KDF_PARAMS, deriveKeys, type KdfParams } from './kdf'

export const PROTECTED_KEY_AAD = 'pm:v1:protected-key'

export interface AccountCredentials {
  /** Base64, the only derived value sent to the server. */
  authHash: string
  /** Base64 of the 16-byte KDF salt. */
  kdfSalt: string
  kdfParams: KdfParams
  /** The sealed vault key, `v1.<iv>.<ciphertext>`. */
  protectedKey: string
  /** Non-extractable, in memory only. */
  vaultKey: CryptoKey
}

/** Everything a brand-new account needs, derived and generated locally. */
export async function createAccountCredentials(
  masterPassword: string,
  params: KdfParams = DEFAULT_KDF_PARAMS
): Promise<AccountCredentials> {
  const salt = randomBytes(16)
  const { encryptionKey, authenticationKey } = await deriveKeys(masterPassword, salt, params)

  const rawVaultKey = randomBytes(32)
  try {
    const wrappingKey = await importAesKey(encryptionKey)
    const protectedKey = await encrypt(
      wrappingKey,
      bytesToBase64(rawVaultKey),
      PROTECTED_KEY_AAD
    )
    return {
      authHash: bytesToBase64(authenticationKey),
      kdfSalt: bytesToBase64(salt),
      kdfParams: params,
      protectedKey,
      vaultKey: await importAesKey(rawVaultKey)
    }
  } finally {
    wipe(rawVaultKey)
    wipe(encryptionKey)
    wipe(authenticationKey)
  }
}

/** Derives the value the server checks at login. Nothing else leaves. */
export async function deriveAuthHash(
  masterPassword: string,
  kdfSalt: string,
  params: KdfParams = DEFAULT_KDF_PARAMS
): Promise<string> {
  const { encryptionKey, authenticationKey } = await deriveKeys(
    masterPassword,
    base64ToBytes(kdfSalt),
    params
  )
  wipe(encryptionKey)
  const value = bytesToBase64(authenticationKey)
  wipe(authenticationKey)
  return value
}

export interface UnlockResult {
  authHash: string
  vaultKey: CryptoKey
}

export interface RawUnlockResult {
  authHash: string
  /** Caller must wipe this. Only the change-password flow needs it. */
  rawVaultKey: Uint8Array
}

/**
 * Opens the sealed vault key and hands back its raw bytes.
 *
 * Only the change-password flow uses this, because re-sealing needs the key
 * material itself. Everywhere else uses {@link unlockVaultKey}, which keeps
 * the key non-extractable.
 */
export async function openProtectedKey(
  masterPassword: string,
  kdfSalt: string,
  params: KdfParams,
  protectedKey: string
): Promise<RawUnlockResult> {
  const { encryptionKey, authenticationKey } = await deriveKeys(
    masterPassword,
    base64ToBytes(kdfSalt),
    params
  )
  try {
    const wrappingKey = await importAesKey(encryptionKey)
    const rawBase64 = await decrypt(wrappingKey, protectedKey, PROTECTED_KEY_AAD)
    return {
      authHash: bytesToBase64(authenticationKey),
      rawVaultKey: base64ToBytes(rawBase64)
    }
  } finally {
    wipe(encryptionKey)
    wipe(authenticationKey)
  }
}

/**
 * Opens the sealed vault key with the master password.
 *
 * Returns the auth hash too, so a caller that also needs to log in derives
 * Argon2id once rather than twice. The key is imported as non-extractable,
 * so script running in this page cannot read its bytes back out.
 */
export async function unlockVaultKey(
  masterPassword: string,
  kdfSalt: string,
  params: KdfParams,
  protectedKey: string
): Promise<UnlockResult> {
  const { authHash, rawVaultKey } = await openProtectedKey(
    masterPassword,
    kdfSalt,
    params,
    protectedKey
  )
  try {
    return { authHash, vaultKey: await importAesKey(rawVaultKey) }
  } finally {
    wipe(rawVaultKey)
  }
}

/**
 * Re-seals the existing vault key under a new master password.
 *
 * The vault key itself is unchanged, which is why no item has to be touched.
 */
export async function reprotectVaultKey(
  currentVaultKeyRaw: Uint8Array,
  newMasterPassword: string,
  params: KdfParams = DEFAULT_KDF_PARAMS
): Promise<{ authHash: string; kdfSalt: string; kdfParams: KdfParams; protectedKey: string }> {
  const salt = randomBytes(16)
  const { encryptionKey, authenticationKey } = await deriveKeys(
    newMasterPassword,
    salt,
    params
  )
  try {
    const wrappingKey = await importAesKey(encryptionKey)
    return {
      authHash: bytesToBase64(authenticationKey),
      kdfSalt: bytesToBase64(salt),
      kdfParams: params,
      protectedKey: await encrypt(
        wrappingKey,
        bytesToBase64(currentVaultKeyRaw),
        PROTECTED_KEY_AAD
      )
    }
  } finally {
    wipe(encryptionKey)
    wipe(authenticationKey)
  }
}
