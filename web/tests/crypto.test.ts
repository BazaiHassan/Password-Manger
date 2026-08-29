// @vitest-environment node
/**
 * Client-side cryptography.
 *
 * These run against the real WebCrypto implementation and the real Argon2id
 * WebAssembly module — no mocks, because the point is to prove the actual
 * primitives are wired together correctly.
 */

import { describe, expect, it } from 'vitest'

import {
  DecryptionError,
  decrypt,
  decryptJson,
  encrypt,
  encryptJson,
  importAesKey
} from '../app/lib/crypto/cipher'
import {
  base64ToBytes,
  bytesToBase64,
  bytesToUtf8,
  randomBytes,
  utf8ToBytes,
  wipe
} from '../app/lib/crypto/encoding'
import { DEFAULT_KDF_PARAMS, deriveKeys, deriveMasterKey } from '../app/lib/crypto/kdf'
import {
  createAccountCredentials,
  deriveAuthHash,
  openProtectedKey,
  reprotectVaultKey,
  unlockVaultKey
} from '../app/lib/crypto/vault-key'

const AAD = '11111111-2222-3333-4444-555555555555'

// Argon2id at 64 MiB is deliberately slow; these tests need room.
const SLOW = 60_000

async function testKey(): Promise<CryptoKey> {
  return importAesKey(randomBytes(32))
}

describe('encoding', () => {
  it('round-trips text through base64', () => {
    const original = 'رمز عبور — passphrase 123'
    expect(bytesToUtf8(base64ToBytes(bytesToBase64(utf8ToBytes(original))))).toBe(
      original
    )
  })

  it('zeroes a buffer on wipe', () => {
    const bytes = randomBytes(32)
    wipe(bytes)
    expect([...bytes].every((byte) => byte === 0)).toBe(true)
  })

  it('never returns the same random block twice', () => {
    const seen = new Set(
      Array.from({ length: 200 }, () => bytesToBase64(randomBytes(16)))
    )
    expect(seen.size).toBe(200)
  })
})

describe('AES-256-GCM envelope', () => {
  it('round-trips a value', async () => {
    const key = await testKey()
    const envelope = await encrypt(key, 'hunter2', AAD)
    expect(await decrypt(key, envelope, AAD)).toBe('hunter2')
  })

  it('uses the versioned three-part format', async () => {
    const key = await testKey()
    const parts = (await encrypt(key, 'x', AAD)).split('.')
    expect(parts).toHaveLength(3)
    expect(parts[0]).toBe('v1')
    expect(base64ToBytes(parts[1]!)).toHaveLength(12)
  })

  it('produces a fresh IV for every encryption', async () => {
    const key = await testKey()
    const ivs = new Set<string>()
    for (let index = 0; index < 200; index += 1) {
      ivs.add((await encrypt(key, 'same plaintext', AAD)).split('.')[1]!)
    }
    expect(ivs.size).toBe(200)
  })

  it('produces different ciphertext for identical plaintext', async () => {
    const key = await testKey()
    const first = await encrypt(key, 'same plaintext', AAD)
    const second = await encrypt(key, 'same plaintext', AAD)
    expect(first).not.toBe(second)
  })

  it('rejects a ciphertext whose tag was tampered with', async () => {
    const key = await testKey()
    const envelope = await encrypt(key, 'hunter2', AAD)
    const [version, iv, body] = envelope.split('.')

    // Flip a bit in the decoded bytes rather than in the base64 text: the
    // final base64 character can carry padding bits only, so editing it may
    // leave the underlying ciphertext identical.
    const bytes = base64ToBytes(body!)
    bytes[bytes.length - 1] ^= 0x01

    await expect(
      decrypt(key, `${version}.${iv}.${bytesToBase64(bytes)}`, AAD)
    ).rejects.toBeInstanceOf(DecryptionError)
  })

  it('rejects a ciphertext whose body was tampered with', async () => {
    const key = await testKey()
    const envelope = await encrypt(key, 'hunter2', AAD)
    const [version, iv, body] = envelope.split('.')

    const bytes = base64ToBytes(body!)
    bytes[0] ^= 0xff

    await expect(
      decrypt(key, `${version}.${iv}.${bytesToBase64(bytes)}`, AAD)
    ).rejects.toBeInstanceOf(DecryptionError)
  })

  it('rejects a ciphertext decrypted under a different IV', async () => {
    const key = await testKey()
    const envelope = await encrypt(key, 'hunter2', AAD)
    const [version, , body] = envelope.split('.')

    await expect(
      decrypt(key, `${version}.${bytesToBase64(randomBytes(12))}.${body}`, AAD)
    ).rejects.toBeInstanceOf(DecryptionError)
  })

  it('rejects ciphertext moved onto a different item id', async () => {
    const key = await testKey()
    const envelope = await encrypt(key, 'hunter2', AAD)
    await expect(
      decrypt(key, envelope, '99999999-2222-3333-4444-555555555555')
    ).rejects.toBeInstanceOf(DecryptionError)
  })

  it('rejects a ciphertext produced under another key', async () => {
    const envelope = await encrypt(await testKey(), 'hunter2', AAD)
    await expect(decrypt(await testKey(), envelope, AAD)).rejects.toBeInstanceOf(
      DecryptionError
    )
  })

  it('rejects an unknown envelope version', async () => {
    const key = await testKey()
    const envelope = await encrypt(key, 'hunter2', AAD)
    const tampered = `v2.${envelope.split('.').slice(1).join('.')}`
    await expect(decrypt(key, tampered, AAD)).rejects.toBeInstanceOf(DecryptionError)
  })

  it('round-trips structured items', async () => {
    const key = await testKey()
    const item = {
      title: 'بانک ملت',
      username: 'user@example.com',
      password: 'p@ssw0rd',
      customFields: [{ name: 'شعبه', type: 'text', value: '۱۲۳' }]
    }
    const envelope = await encryptJson(key, item, AAD)
    expect(await decryptJson(key, envelope, AAD)).toEqual(item)
  })
})

describe('key derivation', () => {
  it(
    'is deterministic for the same password and salt',
    async () => {
      const salt = randomBytes(16)
      const first = await deriveMasterKey('correct horse', salt, DEFAULT_KDF_PARAMS)
      const second = await deriveMasterKey('correct horse', salt, DEFAULT_KDF_PARAMS)
      expect(bytesToBase64(first)).toBe(bytesToBase64(second))
      expect(first).toHaveLength(32)
    },
    SLOW
  )

  it(
    'produces a different key for a different salt',
    async () => {
      const first = await deriveMasterKey('correct horse', randomBytes(16))
      const second = await deriveMasterKey('correct horse', randomBytes(16))
      expect(bytesToBase64(first)).not.toBe(bytesToBase64(second))
    },
    SLOW
  )

  it(
    'separates the encryption key from the authentication key',
    async () => {
      const { encryptionKey, authenticationKey } = await deriveKeys(
        'correct horse',
        randomBytes(16)
      )
      expect(bytesToBase64(encryptionKey)).not.toBe(bytesToBase64(authenticationKey))
      expect(encryptionKey).toHaveLength(32)
      expect(authenticationKey).toHaveLength(32)
    },
    SLOW
  )
})

describe('vault key envelope', () => {
  it(
    'unlocks with the right master password and fails with a wrong one',
    async () => {
      const credentials = await createAccountCredentials('correct horse battery')
      const opened = await unlockVaultKey(
        'correct horse battery',
        credentials.kdfSalt,
        credentials.kdfParams,
        credentials.protectedKey
      )
      expect(opened.authHash).toBe(credentials.authHash)

      await expect(
        unlockVaultKey(
          'wrong password',
          credentials.kdfSalt,
          credentials.kdfParams,
          credentials.protectedKey
        )
      ).rejects.toBeInstanceOf(DecryptionError)
    },
    SLOW
  )

  it(
    'keeps the vault key non-extractable',
    async () => {
      const credentials = await createAccountCredentials('correct horse battery')
      expect(credentials.vaultKey.extractable).toBe(false)
      await expect(
        crypto.subtle.exportKey('raw', credentials.vaultKey)
      ).rejects.toBeTruthy()
    },
    SLOW
  )

  it(
    'derives the same auth hash the account was created with',
    async () => {
      const credentials = await createAccountCredentials('correct horse battery')
      const derived = await deriveAuthHash(
        'correct horse battery',
        credentials.kdfSalt,
        credentials.kdfParams
      )
      expect(derived).toBe(credentials.authHash)
    },
    SLOW
  )

  it(
    'changing the master password leaves item ciphertext readable',
    async () => {
      const credentials = await createAccountCredentials('first password')
      const envelope = await encrypt(credentials.vaultKey, 'my secret', AAD)

      const { rawVaultKey } = await openProtectedKey(
        'first password',
        credentials.kdfSalt,
        credentials.kdfParams,
        credentials.protectedKey
      )
      const resealed = await reprotectVaultKey(rawVaultKey, 'second password')
      wipe(rawVaultKey)

      const reopened = await unlockVaultKey(
        'second password',
        resealed.kdfSalt,
        resealed.kdfParams,
        resealed.protectedKey
      )
      expect(await decrypt(reopened.vaultKey, envelope, AAD)).toBe('my secret')
      expect(resealed.authHash).not.toBe(credentials.authHash)
    },
    SLOW
  )

  it(
    'never puts the master password or vault key in the outbound payload',
    async () => {
      const credentials = await createAccountCredentials('a very secret master pw')
      const outbound = JSON.stringify({
        authHash: credentials.authHash,
        kdfSalt: credentials.kdfSalt,
        kdfParams: credentials.kdfParams,
        protectedKey: credentials.protectedKey
      })
      expect(outbound).not.toContain('a very secret master pw')
      expect(outbound).not.toContain('vaultKey')
    },
    SLOW
  )
})
