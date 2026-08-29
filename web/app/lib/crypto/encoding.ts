/** Byte/text/base64 conversions used by the crypto layer. */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function utf8ToBytes(text: string): Uint8Array {
  return encoder.encode(text)
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return decoder.decode(bytes)
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return bytes
}

/**
 * Overwrites a buffer that held key material.
 *
 * JavaScript gives no guarantee that the original bytes are gone from memory
 * — the engine may have copied them — but zeroing removes the obvious copy
 * and shortens the window in which a heap snapshot is useful.
 */
export function wipe(bytes: Uint8Array): void {
  bytes.fill(0)
}
