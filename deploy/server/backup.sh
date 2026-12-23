#!/usr/bin/env bash
# Daily PNS backup on the server: database + uploaded files. Keeps 14 days.
# crontab -e:  15 2 * * *  $HOME/pns/backup.sh >> $HOME/pns/backups/backup.log 2>&1
# Copy ~/pns/backups off the server regularly.
set -euo pipefail
cd "$(dirname "$0")"
day=$(date +%F)
mkdir -p backups

docker exec pns-db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "backups/pns-$day.dump"
# Read through the app container: the private folder belongs to its user only.
docker exec pns-app tar -C /app -czf - public/uploads storage/private > "backups/files-$day.tar.gz"

[ "$(stat -c %s "backups/pns-$day.dump")" -gt 1024 ] || { echo "$(date) database dump looks empty" >&2; exit 1; }
find backups -maxdepth 1 -type f \( -name 'pns-*.dump' -o -name 'files-*.tar.gz' \) -mtime +14 -delete
echo "$(date) backup ok: $(du -ch backups/*-"$day".* | tail -1 | cut -f1)"
