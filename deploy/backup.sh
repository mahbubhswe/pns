#!/usr/bin/env bash
# Daily PNS backup: database dump + uploaded files (public and private).
# Cron (as the pns user):  15 2 * * *  /srv/pns/app/deploy/backup.sh >> /srv/pns/backups/backup.log 2>&1
# Keeps the last 14 days. Copy /srv/pns/backups off the server regularly.
set -euo pipefail
cd "$(dirname "$0")/.."
dest=/srv/pns/backups/$(date +%F)
mkdir -p "$dest"

docker compose -p pns exec -T db sh -c 'pg_dump --no-owner --no-privileges -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > "$dest/db.sql.gz"
docker compose -p pns exec -T app tar -C /app -czf - public/uploads storage/private > "$dest/files.tar.gz"

# A dump smaller than 1 KB means something went wrong.
[ "$(stat -c %s "$dest/db.sql.gz")" -gt 1024 ] || { echo "$(date) backup looks empty" >&2; exit 1; }
find /srv/pns/backups -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
echo "$(date) backup ok: $(du -sh "$dest" | cut -f1)"
