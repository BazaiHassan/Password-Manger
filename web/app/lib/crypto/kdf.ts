/**
 * Key derivation, entirely in the browser.
 *
 * Argon2id comes from hash-wasm, which ships the reference implementation
 * compiled to WebAssembly and inlined into the bundle — no network fetch, no
 * CDN. HKDF and AES-GCM come from the browser's own WebCrypto.
 *
 * The master password, the master key and both derived keys never leave this
 * module's callers, and none of them is ever sent to the server.
 */

import { argon2id } from 'hash-wasm'

import { base64ToBytes, utf8ToBytes, wipe } from './encoding'

export interface KdfParams {
  alg: 'argon2id'
  v: 19
  /** Memory cost in KiB. */
  m: number
  /** Iterations. */
  t: number
  /** Lanes. */
  p: number
  len: 32
}

export const DEFAULT_KDF_PARAMS: KdfParams = {
  alg: 'argon2id',
  v: 19,
  m: 65536, // 64 MiB
  t: 3,
  p: 1,
  len: 32
}

export const HKDF_INFO_ENCRYPTION = 'pm:v1:vault-encryption'
export const HKDF_INFO_AUTHENTICATION = 'pm:v1:server-authentication'

/** Argon2id over the master password. This is the expensive step. */
export async function deriveMasterKey(
  masterPassword: string,
  salt: Uint8Array,
  params: KdfParams = DEFAULT_KDF_PARAMS
): Promise<Uint8Array> {
  return argon2id({
    password: masterPassword,
    salt,
    parallelism: params.p,
    iterations: params.t,
    memorySize: params.m,
    hashLength: params.len,
    outputType: 'binary'
  })
}

async function hkdf(
  masterKey: Uint8Array,
  salt: Uint8Array,
  info: string
): Promise<Uint8Array> {
  const baseKey = await crypto.subtle.importKey('raw', masterKey, 'HKDF', false, [
    'deriveBits'
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: utf8ToBytes(info) },
    baseKey,
    256
  )
  return new Uint8Array(bits)
}

export interface DerivedKeys {
  /** Wraps and unwraps the vault key. Never leaves the browser. */
  encryptionKey: Uint8Array
  /** The only derived value the server ever sees. */
  authenticationKey: Uint8Array
}

export async function deriveKeys(
  masterPassword: string,
  salt: Uint8Array,
  params: KdfParams = DEFAULT_KDF_PARAMS
): Promise<DerivedKeys> {
  const masterKey = await deriveMasterKey(masterPassword, salt, params)
  try {
    return {
      encryptionKey: await hkdf(masterKey, salt, HKDF_INFO_ENCRYPTION),
      authenticationKey: await hkdf(masterKey, salt, HKDF_INFO_AUTHENTICATION)
    }
  } finally {
    wipe(masterKey)
  }
}

export function decodeSalt(base64Salt: string): Uint8Array {
  return base64ToBytes(base64Salt)
}
