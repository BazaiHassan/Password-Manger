# Security design

This document describes exactly what is encrypted, with which parameters, and
why each was chosen. It is meant to be enough for someone to audit the system
without reading the whole codebase — and enough for someone to notice if a
future change quietly weakens it.

The user-facing summary, including what is deliberately *not* protected, is in
[README.md](README.md#threat-model).

---

## 1. Principles

1. **No invented cryptography.** Every primitive comes from a standard
   implementation: Argon2id from `hash-wasm` (browser) and `argon2-cffi`
   (server), HKDF and AES-256-GCM from the browser's WebCrypto, SHA-256 and
   HMAC from the platform, JWT signing from PyJWT, and full-file encryption
   from SQLCipher. There is no hand-rolled construction anywhere.
2. **The server is untrusted with content.** It receives ciphertext and
   metadata. Losing the server entirely must not reveal a single stored value.
3. **Fail closed.** A missing or malformed secret is a startup failure. A
   ciphertext that does not match its authentication tag is an error, never a
   partial result.
4. **Nothing secret is ever logged.** Not the master password, not the derived
   values, not request bodies, not the database key.

---

## 2. Key hierarchy

Everything in this section happens in the browser.

```
userSalt      = 16 bytes from crypto.getRandomValues()      once, at registration

masterKey     = Argon2id(password  = masterPassword,
                         salt      = userSalt,
                         m         = 65536 KiB (64 MiB),
                         t         = 3,
                         p         = 1,
                         hashLen   = 32)

encKey        = HKDF-SHA256(ikm  = masterKey,
                            salt = userSalt,
                            info = "pm:v1:vault-encryption",
                            L    = 32)

authHash      = HKDF-SHA256(ikm  = masterKey,
                            salt = userSalt,
                            info = "pm:v1:server-authentication",
                            L    = 32)

vaultKey      = 32 bytes from crypto.getRandomValues()      once, at registration

protectedKey  = "v1." || b64(iv) || "." ||
                b64(AES-256-GCM(key = encKey,
                                iv  = 12 fresh random bytes,
                                pt  = b64(vaultKey),
                                aad = "pm:v1:protected-key"))
```

**Leaves the browser:** `authHash`, `userSalt`, the KDF parameters, and
`protectedKey`.

**Never leaves the browser:** `masterPassword`, `masterKey`, `encKey`,
`vaultKey`.

`masterKey` and `encKey` are zeroed with `Uint8Array.fill(0)` as soon as they
have served their purpose. JavaScript offers no guarantee that no copy remains
elsewhere in the heap — the engine may have moved the buffer — but wiping
removes the obvious copy and shortens the window in which a heap snapshot is
useful.

### Why the two derived keys are separated by HKDF

`encKey` and `authHash` come from the same master key but through different
`info` strings, so they are computationally independent. The server learns
`authHash`; that tells it nothing about `encKey`, and therefore nothing that
helps it open `protectedKey`.

### Why a separate vault key

Item ciphertext is encrypted under `vaultKey`, which is random and unrelated
to the password. The password protects only the envelope around it. Changing
the master password therefore re-encrypts 32 bytes rather than the whole
vault: no long migration, no partially re-encrypted state, and no window in
which some items use the old key and some the new.

### Parameter choices

| Parameter | Value | Reasoning |
|---|---|---|
| Argon2**id** | — | The hybrid mode: side-channel resistance from Argon2i on the first pass, GPU resistance from Argon2d afterwards. This is the variant RFC 9106 recommends when there is no reason to prefer another. |
| `m = 64 MiB` | memory cost | Well above OWASP's 19 MiB floor. Memory is what makes GPU and ASIC attacks expensive; raising it is worth more than raising iterations. It costs one to three seconds on a slow phone, which is accepted. |
| `t = 3` | iterations | RFC 9106's second recommended profile at this memory size. |
| `p = 1` | lanes | Browsers give the WASM module a single thread; extra lanes would add no real parallelism. |
| 32-byte output | — | Matches AES-256 and HKDF-SHA256 without truncation. |
| 16-byte salt | — | The standard length; unique per account, generated once and stored in the clear because it is not secret. |

The server enforces these as *minimums* on registration (`m ≥ 65536`,
`t ≥ 3`, `p ≥ 1`, `len = 32`). A tampered or downgraded client cannot register
an account whose master key is cheap to brute-force.

---

## 3. Item encryption

```
itemId     = UUIDv4, generated in the browser
ciphertext = "v1." || b64(iv) || "." || b64(AES-256-GCM(key = vaultKey,
                                                        iv  = 12 fresh random bytes,
                                                        pt  = JSON(item),
                                                        aad = itemId))
```

- **A fresh random IV for every encryption.** Never a counter, never reused.
  Nonce reuse under GCM is catastrophic — it leaks the XOR of two plaintexts
  and can reveal the authentication subkey — so the IV comes from
  `crypto.getRandomValues()` on every single call, including re-saves of the
  same item. `web/tests/crypto.test.ts` asserts that 200 encryptions of
  identical plaintext produce 200 distinct IVs and 200 distinct ciphertexts.
- **A 128-bit tag**, the GCM default, appended to the ciphertext.
- **Associated data is mandatory and equals the row's id.** This binds a blob
  to the row it belongs to: moving ciphertext from one item onto another makes
  the tag check fail. It is also why the item id is generated client-side — it
  has to exist before encryption. The server rejects a duplicate id with 409.
- **The envelope is versioned.** `v1` is checked explicitly; an unrecognised
  prefix is refused rather than guessed at. A future `v2` can change the
  algorithm without ambiguity.
- Folder names, tag names, attachment filenames and attachment bodies use the
  same envelope, with their own row id as associated data.

### What is inside the ciphertext

Everything the user typed, plus a few things a naive design would leave in the
clear:

```json
{
  "title": "...",
  "notes": "...",
  "favorite": false,
  "customFields": [{ "name": "...", "type": "text", "value": "..." }],
  "lastUsedAt": "...",
  "useCount": 0,
  "secretUpdatedAt": "...",
  "…type-specific fields": "..."
}
```

The favourite flag and the usage counters are inside the blob deliberately.
The original schema sketch had them as columns; keeping them encrypted costs
nothing — sorting and filtering already happen in the browser on decrypted
data — and denies the server a usage profile.

### What is outside it

`id`, `user_id`, `type`, `folder_id`, tag membership, `created_at`,
`updated_at`, `deleted_at`, attachment `size_bytes`, and tag `color`.

These are needed to address rows, to run `?since=` incremental sync, to sweep
the 30-day trash, and to enforce the attachment size limit without decrypting.
The consequences are spelled out in the README's threat model.

---

## 4. Authentication

### Registration

The browser sends `email`, `authHash`, `kdfSalt`, `kdfParams`,
`protectedKey`. The server stores:

```
stored_auth = Argon2id(authHash, salt = 16 random bytes,
                       m = 19456 KiB, t = 2, p = 1, len = 32)
```

**Why the server's parameters are lighter than the browser's.** The input here
is not a human password; it is a 256-bit HKDF output with full entropy.
Guessing it is infeasible no matter what the cost factor is. This second pass
exists purely so that a stolen database row cannot be replayed *as a
credential* — it is defence in depth layered on an already-hard input, not the
primary work factor. The profile used is OWASP's documented minimum. The
encoded hash carries its own parameters, so they can be raised later and
existing hashes are transparently upgraded on the next successful login.

### Login

1. `POST /api/auth/prelogin { email }` → `{ kdfSalt, kdfParams }`.
2. The browser derives `authHash` and posts it with the address.
3. On success the server sets session cookies and returns `protectedKey`.
4. The browser unwraps `protectedKey` with `encKey` and imports the result as
   a **non-extractable** `CryptoKey`.

### Resistance to user enumeration

`prelogin` must return a per-account salt, which naively tells an attacker
which addresses exist. Instead, for an unknown address it returns:

```
fakeSalt = HMAC-SHA256(ENUMERATION_SECRET, normalize(email))[0:16]
```

Deterministic, so asking twice gives the same answer; unpredictable, so it
cannot be distinguished from a real salt without the server secret; and the
default KDF parameters are returned in both cases.

Login failures are identical for "no such account" and "wrong password" — same
status, same error code, same wording — and an unknown account still pays the
cost of a dummy Argon2id verification so the timing matches. Every
credential-checking endpoint is additionally padded to a 250 ms floor.

### Rate limiting

Two independent counters, both persisted in the database so a restart does not
clear them:

- per client address: `ip:<address>`
- per account: `account:<HMAC-SHA256(ENUMERATION_SECRET, "ratelimit:" + email)>`

The account key is hashed so that the throttling table cannot be mined for the
list of registered addresses. The default is 10 attempts per 15 minutes on
either counter; exceeding it returns 429 without revealing which counter
tripped. A successful login clears both.

### Sessions

| Cookie | Contents | Flags | Path |
|---|---|---|---|
| `pm_access` | JWT, HS256, 15-minute lifetime | `HttpOnly`, `Secure`, `SameSite=Strict` | `/api` |
| `pm_refresh` | opaque, 48 random bytes, 14 days | `HttpOnly`, `Secure`, `SameSite=Strict` | `/api/auth` |
| `pm_csrf` | opaque, 32 random bytes | `Secure`, `SameSite=Strict`, **not** `HttpOnly` | `/` |

Only the SHA-256 of the refresh token is stored, so a database leak does not
hand out live sessions. The refresh cookie is scoped to `/api/auth` so it is
not attached to ordinary vault requests.

**Refresh rotation with reuse detection.** Each refresh issues a new token and
revokes the old one. Presenting an already-rotated token is treated as theft:
the entire session family is revoked, and the event is recorded in the audit
log. Both the legitimate user and the attacker are logged out, which is the
correct outcome — the user re-authenticates, the attacker cannot.

**CSRF.** `SameSite=Strict` is not relied on alone. Every non-GET request must
carry an `X-CSRF-Token` header matching the `pm_csrf` cookie, *and* the
SHA-256 of that value must match the `csrf` claim inside the signed access
token. Binding it to the token defeats an attacker who can plant a cookie but
cannot mint a token. All three comparisons use `hmac.compare_digest`.

The CSRF cookie is scoped to `/` rather than `/api` because the SPA runs at
`/vault` and has to read it from there — a lesson learned the hard way, and
now pinned by a regression test.

---

## 5. At-rest encryption (layer 2)

The whole SQLite file is encrypted by SQLCipher 4 (AES-256-CBC with
HMAC-SHA512 page authentication). The key is supplied as raw bytes:

```sql
PRAGMA key = "x'<64 hex characters>'"
```

Passing the key in raw hex form means SQLCipher uses it directly instead of
running its own PBKDF2 over a passphrase — the value in `DB_ENCRYPTION_KEY` is
already 32 bytes of `openssl rand` output, so a second KDF would add latency
and no strength. The pragma is issued as the first statement on every
connection, through the DBAPI cursor rather than the ORM, so it never appears
in SQLAlchemy's statement log (which is off regardless).

`api/tests/test_db_encryption.py` asserts that the file does not begin with
`SQLite format 3`, that a value written through the ORM does not appear as a
string in the file, and that a wrong key fails to open it.

**What this layer is worth.** It protects a stolen disk, a copied volume, or a
leaked backup archive. It does **not** protect against an attacker who already
has root on the running host, because the key is in that host's environment.
The meaningful protection for item content is always layer 1.

---

## 6. Browser-side handling of the key

- The vault key is imported with `extractable: false`. Script running in the
  page — including script injected through an XSS hole — can use it to decrypt
  but cannot read its bytes back out or exfiltrate it.
- It is held in a plain module-level binding inside the Pinia store, not in
  reactive state, so it never appears in a devtools snapshot or in any future
  persistence plugin.
- It is **never** written to `localStorage`, `sessionStorage`, IndexedDB, or a
  cookie. Only the theme, language and layout preferences go to
  `localStorage`, under the key `pm.settings`.
- Auto-lock drops the key and every decrypted item from memory after 5 minutes
  of inactivity (configurable), when the tab is backgrounded, and on page
  unload. The user is warned 20 seconds before.
- Locking is not a UI state: after it fires, the items genuinely cannot be
  read again without the master password.

---

## 7. Transport and browser hardening

Served by nginx with:

```
Content-Security-Policy: default-src 'none';
  script-src 'self' 'wasm-unsafe-eval' 'sha256-…' …;
  style-src 'self'; style-src-attr 'unsafe-inline';
  img-src 'self' data: blob:; font-src 'self'; connect-src 'self';
  worker-src 'self' blob:; object-src 'none'; base-uri 'none';
  form-action 'none'; frame-ancestors 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: <every feature denied>
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
Cross-Origin-Resource-Policy: same-origin
```

Notes on the two concessions:

- **`wasm-unsafe-eval`** is required to instantiate the Argon2id WebAssembly
  module. It permits WebAssembly compilation and nothing else; it does not
  re-enable `eval` or inline script.
- **`style-src-attr 'unsafe-inline'`** allows inline `style` attributes, which
  Vue uses for bound styles. Style attributes cannot execute script. The main
  `style-src` has no `unsafe-inline`.

Inline `<script>` elements — there is exactly one, the theme bootstrap that
prevents a flash of the wrong palette — are allowed by exact SHA-256 hash,
computed at build time by `web/scripts/csp-hashes.mjs` and written into the
nginx config. Adding an inline script without rebuilding simply breaks, which
is the desired failure mode.

---

## 8. Container hardening

- Both containers run as UID 10001, never root.
- `read_only: true` on the root filesystem; the only writable paths are a
  16 MiB `tmpfs` at `/tmp` and, for the API, the database volume.
- `cap_drop: [ALL]` and `security_opt: [no-new-privileges:true]`.
- The API publishes no port at all; it is reachable only from nginx over the
  internal Compose network.
- Only nginx is published, and only on `127.0.0.1:8080`.
- The `vault-net` network is `internal: true`, so it has no gateway: the API
  container cannot reach the internet even if something tried. `web` is also
  attached to a second network purely so its port can be published.
- Health checks on both services, with `depends_on: condition: service_healthy`.
- No secret is baked into an image; all three come from `.env` at runtime.

---

## 9. Import

An import from another password manager is the one moment this application
handles someone else's plaintext. It is confined to the browser:

1. The file is read with `File.text()` and parsed in the page. It is never
   uploaded.
2. Each row becomes an item and is encrypted under the vault key with a freshly
   generated id as associated data, exactly like an item typed by hand.
3. The whole batch goes to `POST /api/import` in one request. The server
   inserts the ids it does not already have and skips the rest; it never sees
   a plaintext field.

The batch is assembled once, before the first `await`, and a second submission
is refused while one is in flight, so an import cannot be applied twice or land
half-finished.

## 10. Logging

The audit log records that an event happened and nothing about what it
touched: action name, address, user agent, timestamp. There is no item id, no
title and no ciphertext in it. The recorded actions are a fixed vocabulary
(`auth.login.success`, `auth.refresh.reuse_detected`, `vault.item.created`, …)
defined in `app/core/audit.py`.

nginx logs the request line and status only — never bodies, never cookies.
Uvicorn's access log is left at its default, which also excludes bodies.
Validation errors deliberately drop Pydantic's field detail, because that
detail can contain the submitted value.

---

## 11. Known limitations

1. **XSS during an unlocked session** can read items. Non-extractable keys and
   a strict CSP raise the bar; they do not remove the risk.
2. **Clipboard clearing is best effort.** The page must be focused to write to
   the clipboard, and the operating system's clipboard history may already
   hold a copy.
3. **Memory zeroing is advisory** in a garbage-collected runtime.
4. **Rate limiting is per API process.** Correct for the single-container
   deployment this ships as; scaling out would need a shared store.
5. **Metadata is unencrypted**, as itemised above.
6. **No hardware-backed key storage.** WebAuthn or a passkey-wrapped vault key
   would be a natural next step and is not implemented.
7. **`DB_ENCRYPTION_KEY` sits beside the data** on a compromised host.

---

## Reporting a problem

This is a self-hosted, single-user application with no vendor behind it. If
you find a flaw, open an issue in your own copy of the repository — and if you
run it for anyone but yourself, tell them what you found.
