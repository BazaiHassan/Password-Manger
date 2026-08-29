# Vault — a self-hosted, zero-knowledge password manager

Runs entirely on one machine, behind `127.0.0.1`, with no internet access at
runtime. Everything you type is encrypted in your browser before it is sent,
and the server stores ciphertext it has no key for.

```bash
./scripts/init.sh     # generate .env with fresh random secrets
make up               # build and start
open http://localhost:8080
```

Two containers: `api` (FastAPI + SQLite/SQLCipher) and `web` (static Nuxt SPA
served by nginx, which also proxies `/api`). The database is a single file on
a named Docker volume. There is no third service and no external dependency.

---

## Table of contents

- [Quick start](#quick-start)
- [What this protects, and what it does not](#threat-model)
- [How the encryption works](#how-the-encryption-works)
- [Backup and restore](#backup-and-restore)
- [Changing your master password](#changing-your-master-password)
- [Deliberate trade-offs](#deliberate-trade-offs)
- [Why these technologies](#why-these-technologies)
- [Development](#development)

---

## Quick start

Requirements: Docker with the Compose plugin, and `openssl` to generate
secrets. Nothing else — no Node, no Python on the host.

```bash
git clone <this repository>
cd PasswordManager

./scripts/init.sh          # writes .env (mode 600) with three random keys
make up                    # builds both images and starts them
```

Open <http://localhost:8080> and create your account.

> **Back up `DB_ENCRYPTION_KEY` from `.env` somewhere separate.** Without it
> the database file cannot be opened, and no backup can be restored.

Close registration once your account exists by setting
`ALLOW_REGISTRATION=false` in `.env` and running `make restart`.

### Useful commands

| Command | What it does |
|---|---|
| `make up` | Build if needed and start on `127.0.0.1:8080` |
| `make down` | Stop; data is kept |
| `make logs` | Follow both services |
| `make test` | Run the backend and frontend suites in containers |
| `make backup` | Snapshot the encrypted database into `./backups` |
| `make restore FILE=backups/vault-….tar.gz` | Restore a snapshot |
| `make reset` | Delete the volume and every stored item (irreversible) |

### Use it over `http://localhost`, not over your LAN

The browser's WebCrypto API is only available in a *secure context*.
`http://localhost` counts as one; `http://192.168.1.x:8080` does not, and the
app will fail to derive any key there. If you want to reach the vault from
another machine, put it behind a reverse proxy with a real TLS certificate, or
reach it through an SSH tunnel:

```bash
ssh -N -L 8080:127.0.0.1:8080 you@your-server
```

---

## Threat model

### What is protected

| Attacker | Outcome |
|---|---|
| Someone who steals the database file or a backup archive | Nothing readable. The file is SQLCipher-encrypted, and each row inside is separately encrypted with a key derived from your master password. |
| Someone who reads the server's memory, logs, or network traffic | Ciphertext only. The server never receives the master password, the vault key, or any plaintext field — there is nothing in its memory to find. |
| A malicious or compromised server operator | Cannot read your items. They can delete or withhold them, and they can see the metadata listed below. |
| Someone who guesses at your login | Argon2id at 64 MiB makes offline guessing expensive; online guessing is rate-limited to 10 attempts per 15 minutes per address *and* per account. |
| Someone who finds your unattended, unlocked screen | The vault auto-locks after 5 minutes of inactivity (configurable) and when the tab goes to the background. |
| Someone probing for valid accounts | `/api/auth/prelogin` returns a convincing fake salt for addresses that do not exist, and login failures are identical either way, in both wording and timing. |

### What is **not** protected

- **A forgotten master password.** There is no reset, no recovery e-mail, no
  escrow key, and no back door. This is the point of the design, and it is
  also its sharpest edge.
- **Your device while the vault is unlocked.** Malware, a malicious browser
  extension, or an XSS hole in this app can read items during an unlocked
  session. The vault key is imported as a non-extractable `CryptoKey`, so its
  *bytes* cannot be exfiltrated, but decryption is still possible for as long
  as the tab is unlocked. Short auto-lock times are the mitigation.
- **Metadata.** The following is stored unencrypted, because the server needs
  it to address rows and to sync:

  `item id`, `owner`, `item type`, `folder id`, `tag membership`,
  `created/updated/deleted timestamps`, `attachment size`, `tag colour`,
  and the account's `e-mail address`.

  Someone with the database *key* — not merely the file — can therefore infer:
  how many items you have, of which kinds, how they are grouped, when each was
  created and last changed, and when you were active. They cannot infer any
  title, username, password, URL, note or attachment content. Everything else,
  including the title and the favourite flag, lives inside the ciphertext.
- **A compromised host.** `DB_ENCRYPTION_KEY` lives in the environment of the
  container that opens the database. Anyone with root on the running host can
  read it and open the file — but they still cannot read item contents, which
  are encrypted under your master password (layer 1).
- **Traffic analysis of your own machine.** Request timing and payload sizes
  are visible to anything watching the loopback interface.
- **The clipboard.** Copied secrets are cleared after 30 seconds, but the
  operating system's clipboard manager may have kept a copy first.

---

## How the encryption works

Full detail, including the exact parameters and the reasoning behind each, is
in [SECURITY.md](SECURITY.md). The short version:

```
masterKey    = Argon2id(masterPassword, userSalt, m=64 MiB, t=3, p=1)   ← in the browser
encKey       = HKDF-SHA256(masterKey, info="pm:v1:vault-encryption")
authHash     = HKDF-SHA256(masterKey, info="pm:v1:server-authentication")

vaultKey     = 32 random bytes, generated once at registration
protectedKey = AES-256-GCM(encKey, vaultKey)                            ← sent to the server

item         = AES-256-GCM(vaultKey, JSON(item), aad = item id)         ← sent to the server
```

The server receives `authHash`, `userSalt` and `protectedKey` — and stores an
Argon2id hash *of* `authHash`, so even the value the browser sends is not
directly replayable from a stolen database. It never sees `masterPassword`,
`masterKey`, `encKey` or `vaultKey`.

The vault key is a separate random key rather than something derived from your
password. That indirection is why changing your master password re-encrypts
one small blob instead of every item you own.

---

## Backup and restore

The database is a single file on the `passwordmanager_vault-data` volume.

```bash
make backup                                   # → ./backups/vault-YYYYmmdd-HHMMSS.tar.gz
make restore FILE=backups/vault-20260828-231600.tar.gz
```

`make backup` stops the API for the moment of the snapshot so no write is
half-applied, then restarts it.

**The archive is useless without `DB_ENCRYPTION_KEY`.** Store that key
somewhere other than next to the backups — a password on paper, or another
password manager. A backup plus its key still needs your master password to
reveal any item content.

### Importing from Chrome

Chrome and Edge export saved passwords from
`chrome://password-manager/settings` → **Export passwords**, writing a CSV with
the columns `name,url,username,password,note`.

Settings → Import → **Chrome / Edge**, then choose that file. It is read and
parsed in the browser, and every row is encrypted before a single byte is
sent, so the plaintext export never reaches the server.

The importer handles the awkward parts of a real Chrome export:

- **Duplicates inside the file** are merged. Chrome writes one row per saved
  origin, so the same account often appears several times.
- **Entries already in your vault** are matched by account and host, so a
  second import of the same file adds nothing. The count is shown before you
  commit, and the skip can be switched off.
- **Saved sites with no password** stay logins, keeping the address and the
  username, rather than being flattened into a note that has nowhere to put
  them.
- **Android app credentials** (`android://<hash>@com.example.app/`) are titled
  by their package name instead of the raw blob.
- Commas and quotes inside a password survive intact, and a comma inside a URL
  query string does not split the address in two.

Delete the CSV afterwards: it is a plaintext list of every password you own.

There is also an in-app export (Settings → Export), which produces a JSON file
of the same ciphertext plus your sealed vault key. It can be restored into a
fresh installation and opened with your master password alone, which makes it
the better option for moving between machines. The unencrypted export exists
too, behind an explicit warning and a confirmation checkbox; treat that file
as you would a printed list of every password you own.

---

## Changing your master password

Settings → Account → Change master password.

The browser unwraps the vault key with the current password, re-wraps it under
the new one, and sends only the new envelope and the new auth hash. **No item
is re-encrypted**, so the operation is instant regardless of vault size, and
there is no window where half your items use the old key.

Every other signed-in session is revoked. Existing backups remain openable
with the master password that was in force when they were made, because they
contain the envelope from that time.

---

## Deliberate trade-offs

Where security and convenience conflicted, security won. Each of these is a
choice, not an oversight:

1. **No password recovery.** Adding one would mean the server holding
   something that can open your vault. It does not.
2. **No breach-database lookup.** A "has this password leaked?" check requires
   contacting a third party. The password health dashboard therefore reports
   weakness, reuse, age and missing two-factor — all computed locally — and
   says nothing about leaks.
3. **Argon2id at 64 MiB** takes one to three seconds on a slow phone. The
   parameters are not lowered to make sign-in feel snappier.
4. **Auto-lock defaults to 5 minutes** and to locking when the tab is
   backgrounded. Both are configurable; neither can be disabled entirely.
5. **A strict Content-Security-Policy** with no `unsafe-inline` and no
   `unsafe-eval`. The single exception is `wasm-unsafe-eval`, without which
   the Argon2id WebAssembly module cannot be instantiated. Inline scripts are
   allowed only by exact SHA-256 hash, generated at build time.
6. **The container network has no gateway.** The API container literally
   cannot reach the internet; the offline guarantee is enforced by Docker, not
   only by convention.
7. **Registration is a config flag,** not a first-run wizard, so it cannot be
   left accidentally open.
8. **Metadata is not encrypted.** Encrypting timestamps and types would break
   incremental sync and the trash sweep for very little gain, since anyone who
   can read those columns already has the database key. It is documented above
   rather than hidden.
9. **Rate limiting is stored in the database,** so restarting the API does not
   reset an attacker's counter. It is per-process, so scaling out to several
   API containers would need a shared store.
10. **The unencrypted export exists.** Refusing it would push people toward
    worse workarounds; it is gated behind a warning and a checkbox instead.

---

## Why these technologies

**FastAPI + SQLAlchemy + Alembic (Python 3.12)** for the backend. The deciding
factor was SQLCipher: `sqlcipher3-binary` ships a prebuilt wheel, while the
Node equivalent (`better-sqlite3-multiple-ciphers`) needs a native build inside
the image. `argon2-cffi` is the reference Argon2 binding, Pydantic v2 rejects
malformed input before it reaches any handler, and Alembic is the most mature
migration tool available for this stack.

**Nuxt 4 in SPA mode (`ssr: false`)** for the frontend. With no server
rendering there is no server-side code path that could ever touch a decrypted
value, and the build output is a folder of static files. Pinia holds the vault
key in memory with no persistence plugin; Tailwind v4 resolves every colour
through a CSS variable so themes are data.

**Argon2id via `hash-wasm`** in the browser, because WebCrypto has no Argon2.
`hash-wasm` inlines its WebAssembly as base64 in the bundle, so there is no
second network request and nothing to fetch from a CDN. HKDF and AES-256-GCM
come from the browser's own WebCrypto.

**SQLite with SQLCipher** rather than a database service. The vault is a
single-user, single-machine application; a separate database container would
add an attack surface, a network hop and a second set of credentials in
exchange for nothing.

---

## Development

```bash
# backend: tests run in a container, no local Python needed
make test-api

# frontend
cd web && npm install && npm run test
cd web && npm run dev        # http://localhost:3000, proxying to a running api
```

The test suites include the checks that matter for the security claims above:

- the crypto round trip, IV uniqueness, tag rejection, and associated-data
  binding (`web/tests/crypto.test.ts`);
- a test that stores a marker through the real API and then greps the database
  file on disk for it (`api/tests/test_no_plaintext.py`);
- rate limiting, token rotation, replay detection and CSRF
  (`api/tests/test_auth.py`);
- WCAG AA contrast for every theme (`web/tests/themes.test.ts`);
- identical keys in both locale files (`web/tests/i18n.test.ts`);
- no hard-coded colour anywhere in a component (`web/tests/no-literal-colours.test.ts`).

### Project layout

```
api/                FastAPI service
  app/core/         crypto, cookies, CSRF, rate limiting, audit
  app/models/       SQLAlchemy tables
  app/routers/      auth, items, folders, tags, attachments, export/import
  alembic/          migrations, applied at container start
web/                Nuxt SPA
  app/lib/crypto/   Argon2id, HKDF, AES-GCM envelope, vault key handling
  app/stores/       auth, vault (holds the key), ui, settings
  themes/           one JSON file per theme; adding one needs no code change
  i18n/locales/     fa.json and en.json
scripts/            init, backup, restore
```

### Adding a theme

Drop a JSON file into `web/themes/` with the same token names as the others
and rebuild. `scripts/build-themes.mjs` turns it into CSS variables, adds it
to the picker, and the contrast test will tell you if any pair fails WCAG AA.
No component needs to change, because no component knows a colour.
