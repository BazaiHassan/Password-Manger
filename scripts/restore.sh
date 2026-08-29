#!/usr/bin/env sh
# Restores a backup archive produced by scripts/backup.sh.
# Destroys the current contents of the database volume.
set -eu

cd "$(dirname "$0")/.."

ARCHIVE=${1:-}
if [ -z "$ARCHIVE" ] || [ ! -f "$ARCHIVE" ]; then
    echo "usage: scripts/restore.sh <backups/vault-YYYYmmdd-HHMMSS.tar.gz>" >&2
    exit 1
fi

echo "This will REPLACE the current vault database with $ARCHIVE."
echo "The DB_ENCRYPTION_KEY in .env must be the one this backup was made with."
printf "Type 'restore' to continue: "
read -r answer
[ "$answer" = "restore" ] || { echo "Aborted."; exit 1; }

docker compose down

docker run --rm \
    -v passwordmanager_vault-data:/data \
    -v "$(cd "$(dirname "$ARCHIVE")" && pwd)":/backup:ro \
    alpine:3 sh -c 'rm -rf /data/* /data/..?* /data/.[!.]* 2>/dev/null; tar xzf "/backup/'"$(basename "$ARCHIVE")"'" -C /data'

echo "Restored. Bring the stack back up with: make up"
