#!/usr/bin/env sh
# Generates .env with fresh random secrets. Refuses to clobber an existing one.
set -eu

cd "$(dirname "$0")/.."

if [ -f .env ]; then
    echo "error: .env already exists — refusing to overwrite it." >&2
    echo "       Rotating DB_ENCRYPTION_KEY makes the existing database unreadable." >&2
    exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
    echo "error: openssl is required to generate secrets." >&2
    exit 1
fi

gen() { openssl rand -base64 32 | tr -d '\n'; }

umask 077
awk -v db="$(gen)" -v jwt="$(gen)" -v enum="$(gen)" '
    /^DB_ENCRYPTION_KEY=$/  { print "DB_ENCRYPTION_KEY=" db;    next }
    /^JWT_SECRET=$/         { print "JWT_SECRET=" jwt;          next }
    /^ENUMERATION_SECRET=$/ { print "ENUMERATION_SECRET=" enum; next }
    { print }
' .env.example > .env
chmod 600 .env

echo ".env created with fresh secrets (mode 600)."
echo
echo "IMPORTANT: back up DB_ENCRYPTION_KEY somewhere safe. Without it the"
echo "database file cannot be opened, and no backup can be restored."
