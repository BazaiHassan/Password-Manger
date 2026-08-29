/**
 * Time-based one-time passwords (RFC 6238), computed in the browser.
 *
 * The secret is stored inside the item's ciphertext, so the server never sees
 * it and codes are generated locally. `otpauth` implements the RFC; nothing
 * is hand-rolled here.
 */

import { Secret, TOTP, URI } from 'otpauth'

export interface TotpConfig {
  secret: string
  issuer: string
  label: string
  digits: number
  period: number
  algorithm: string
}

export class InvalidTotpSecretError extends Error {
  constructor() {
    super('Invalid authenticator secret')
    this.name = 'InvalidTotpSecretError'
  }
}

/** Accepts either a bare base32 secret or a full otpauth:// URI. */
export function parseTotp(input: string): TotpConfig {
  const trimmed = input.trim()
  if (!trimmed) throw new InvalidTotpSecretError()

  try {
    if (trimmed.toLowerCase().startsWith('otpauth://')) {
      const parsed = URI.parse(trimmed)
      if (!(parsed instanceof TOTP)) throw new InvalidTotpSecretError()
      return {
        secret: parsed.secret.base32,
        issuer: parsed.issuer ?? '',
        label: parsed.label ?? '',
        digits: parsed.digits,
        period: parsed.period,
        algorithm: parsed.algorithm
      }
    }

    const cleaned = trimmed.replace(/\s+/g, '').toUpperCase()
    const secret = Secret.fromBase32(cleaned)
    return {
      secret: secret.base32,
      issuer: '',
      label: '',
      digits: 6,
      period: 30,
      algorithm: 'SHA1'
    }
  } catch {
    throw new InvalidTotpSecretError()
  }
}

export function generateTotp(config: TotpConfig, at: Date = new Date()): string {
  const totp = new TOTP({
    secret: Secret.fromBase32(config.secret),
    digits: config.digits,
    period: config.period,
    algorithm: config.algorithm
  })
  return totp.generate({ timestamp: at.getTime() })
}

/** Seconds left in the current step, for the countdown ring. */
export function secondsRemaining(period: number, at: Date = new Date()): number {
  return period - (Math.floor(at.getTime() / 1000) % period)
}

/** Groups a code as `123 456` so it can be read aloud without losing place. */
export function formatTotpCode(code: string): string {
  const middle = Math.ceil(code.length / 2)
  return `${code.slice(0, middle)} ${code.slice(middle)}`
}
