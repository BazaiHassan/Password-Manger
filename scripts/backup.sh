#!/usr/bin/env sh
# Consistent backup of the encrypted database volume.
# The API is stopped for the duration so no write is half-applied.
set -eu

cd "$(dirname "$0")/.."

STAMP=$(date +%Y%m%d-%H%M%S)
OUT_DIR=${BACKUP_DIR:-./backups}
OUT="$OUT_DIR/vault-$STAMP.tar.gz"

mkdir -p "$OUT_DIR"

WAS_RUNNING=$(docker compose ps --status running --services 2>/dev/null | grep -c '^api$' || true)
if [ "$WAS_RUNNING" != "0" ]; then
    echo "Stopping api for a consistent snapshot..."
    docker compose stop api >/dev/null
fi

docker run --rm \
    -v passwordmanager_vault-data:/data:ro \
    -v "$(pwd)/$OUT_DIR":/backup \
    alpine:3 tar czf "/backup/$(basename "$OUT")" -C /data .

if [ "$WAS_RUNNING" != "0" ]; then
    docker compose start api >/dev/null
    echo "api restarted."
fi

echo "Backup written to $OUT"
echo
echo "This archive holds the SQLCipher-encrypted database. It is useless"
echo "without DB_ENCRYPTION_KEY from .env — store that key separately."
