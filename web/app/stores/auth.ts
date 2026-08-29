/**
 * Session and unlock state.
 *
 * The distinction that matters: *signed in* means the server accepted the
 * account and set session cookies; *unlocked* means the browser currently
 * holds the vault key. Auto-lock clears the second without touching the
 * first, which is why there is a separate unlock screen.
 */

import { defineStore } from 'pinia'

import { apiRequest } from '~/lib/api'
import { DEFAULT_KDF_PARAMS, type KdfParams } from '~/lib/crypto/kdf'
import {
  createAccountCredentials,
  deriveAuthHash,
  openProtectedKey,
  reprotectVaultKey,
  unlockVaultKey
} from '~/lib/crypto/vault-key'
import { importAesKey } from '~/lib/crypto/cipher'
import { wipe } from '~/lib/crypto/encoding'
import { useVaultStore } from '~/stores/vault'

interface SessionResponse {
  email: string
  protectedKey: string
  kdfSalt: string
  kdfParams: KdfParams
  maxAttachmentBytes: number
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    email: '' as string,
    signedIn: false,
    /** Sealed vault key, useless without the master password. */
    protectedKey: '' as string,
    kdfSalt: '' as string,
    kdfParams: { ...DEFAULT_KDF_PARAMS } as KdfParams,
    /** Server-enforced ceiling, mirrored so the UI can reject early. */
    maxAttachmentBytes: 5 * 1024 * 1024,
    busy: false
  }),

  actions: {
    /** Asks the server whether the cookie session is still valid. */
    async restore(): Promise<boolean> {
      try {
        const session = await apiRequest<SessionResponse>('/api/auth/session')
        this.applySession(session)
        return true
      } catch {
        this.signedIn = false
        return false
      }
    },

    applySession(session: SessionResponse) {
      this.email = session.email
      this.protectedKey = session.protectedKey
      this.kdfSalt = session.kdfSalt
      this.kdfParams = session.kdfParams
      this.maxAttachmentBytes = session.maxAttachmentBytes ?? this.maxAttachmentBytes
      this.signedIn = true
    },

    async register(email: string, masterPassword: string): Promise<void> {
      this.busy = true
      try {
        const credentials = await createAccountCredentials(masterPassword)
        await apiRequest('/api/auth/register', {
          method: 'POST',
          body: {
            email,
            authHash: credentials.authHash,
            kdfSalt: credentials.kdfSalt,
            kdfParams: credentials.kdfParams,
            protectedKey: credentials.protectedKey
          }
        })
        this.applySession({
          email,
          protectedKey: credentials.protectedKey,
          kdfSalt: credentials.kdfSalt,
          kdfParams: credentials.kdfParams,
          maxAttachmentBytes: this.maxAttachmentBytes
        })
        useVaultStore().setKey(credentials.vaultKey)
      } finally {
        this.busy = false
      }
    },

    async login(email: string, masterPassword: string): Promise<void> {
      this.busy = true
      try {
        // The salt has to come from the server first: it is per-account, and
        // for an unknown address the answer is a convincing decoy rather than
        // an error, so this step reveals nothing either way.
        const prelogin = await apiRequest<{ kdfSalt: string; kdfParams: KdfParams }>(
          '/api/auth/prelogin',
          { method: 'POST', body: { email } }
        )
        const authHash = await deriveAuthHash(
          masterPassword,
          prelogin.kdfSalt,
          prelogin.kdfParams
        )
        const session = await apiRequest<SessionResponse>('/api/auth/login', {
          method: 'POST',
          body: { email, authHash }
        })
        this.applySession(session)

        const opened = await unlockVaultKey(
          masterPassword,
          session.kdfSalt,
          session.kdfParams,
          session.protectedKey
        )
        useVaultStore().setKey(opened.vaultKey)
      } finally {
        this.busy = false
      }
    },

    /** Re-derives the key after an auto-lock, without a round trip to log in. */
    async unlock(masterPassword: string): Promise<void> {
      this.busy = true
      try {
        const opened = await unlockVaultKey(
          masterPassword,
          this.kdfSalt,
          this.kdfParams,
          this.protectedKey
        )
        useVaultStore().setKey(opened.vaultKey)
      } finally {
        this.busy = false
      }
    },

    async changeMasterPassword(
      currentPassword: string,
      newPassword: string
    ): Promise<void> {
      this.busy = true
      try {
        const current = await openProtectedKey(
          currentPassword,
          this.kdfSalt,
          this.kdfParams,
          this.protectedKey
        )
        try {
          const resealed = await reprotectVaultKey(current.rawVaultKey, newPassword)
          await apiRequest('/api/auth/change-password', {
            method: 'POST',
            body: {
              currentAuthHash: current.authHash,
              newAuthHash: resealed.authHash,
              newKdfSalt: resealed.kdfSalt,
              newKdfParams: resealed.kdfParams,
              newProtectedKey: resealed.protectedKey
            }
          })
          this.protectedKey = resealed.protectedKey
          this.kdfSalt = resealed.kdfSalt
          this.kdfParams = resealed.kdfParams
          // The vault key is unchanged, so nothing has to be re-encrypted and
          // the session stays usable.
          useVaultStore().setKey(await importAesKey(current.rawVaultKey))
        } finally {
          wipe(current.rawVaultKey)
        }
      } finally {
        this.busy = false
      }
    },

    async logout(): Promise<void> {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST' })
      } catch {
        // Signing out locally matters more than the server acknowledging it.
      }
      useVaultStore().lock()
      this.signedIn = false
      this.email = ''
      this.protectedKey = ''
      this.kdfSalt = ''
    }
  }
})
