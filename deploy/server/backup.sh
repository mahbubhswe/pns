#!/usr/bin/env bash
# PNS backup on the server. Runs every night and before every deploy.
# crontab -e:  15 2 * * *  $HOME/pns/backup.sh >> $HOME/pns/backups/backup.log 2>&1
#
#   Database  one dump a day, 14 days kept. It is small, and the older days
#             undo a mistake that is noticed late.
#   Files     ONE copy, in backups/files/. An uploaded file never changes, so a
#             run only adds the files that are not in the copy yet. Nothing in
#             the copy is ever overwritten or deleted: a file that is removed
#             or damaged on the site stays whole here. (The old way, a full
#             archive of every file each night, filled the disk.)
#
# These copies sit on the same server. `npm run backup` on the office PC
# brings them off the server; do that regularly.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
day=$(date +%F)
copy=backups/files
mkdir -p "$copy"
say() { echo "$(date '+%F %T') $*"; }

# A full disk must stop the backup, not be made worse by it.
free_mb=$(df -Pm . | awk 'NR==2{print $4}')
[ "$free_mb" -gt 3072 ] || { say "only ${free_mb} MB free on the disk: backup not run" >&2; exit 1; }

# --- Database: written aside first, so a failed dump never replaces a good one.
docker exec pns-db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "backups/pns-$day.dump.part"
[ "$(stat -c %s "backups/pns-$day.dump.part")" -gt 1024 ] || { say "database dump looks empty" >&2; rm -f "backups/pns-$day.dump.part"; exit 1; }
mv -f "backups/pns-$day.dump.part" "backups/pns-$day.dump"
find backups -maxdepth 1 -type f -name 'pns-*.dump' -mtime +14 -delete

# --- Files: "size path" of every file on the site and in the copy.
# Read through the app container: the private folder belongs to its user only.
tmp=$(mktemp -d)
incoming="$copy/.incoming"
trap 'rm -rf "$tmp" "$incoming"' EXIT
list='find public/uploads storage/private -type f -exec stat -c "%s %n" {} + 2>/dev/null | LC_ALL=C sort -k2'
docker exec pns-app sh -c "cd /app && $list" > "$tmp/site"
(cd "$copy" && sh -c "$list") > "$tmp/copy" || true
cut -d' ' -f2- "$tmp/site" > "$tmp/site.names"
cut -d' ' -f2- "$tmp/copy" > "$tmp/copy.names"
LC_ALL=C comm -23 "$tmp/site.names" "$tmp/copy.names" > "$tmp/new"
new=$(wc -l < "$tmp/new")

if [ "$new" -gt 0 ]; then
  # Into a side folder first: only files that arrived whole are put in the copy.
  rm -rf "$incoming" && mkdir -p "$incoming"
  docker exec -i pns-app tar -C /app -cf - --no-recursion -T - < "$tmp/new" | tar -C "$incoming" -xf -
  got=$(cd "$incoming" && find . -type f | wc -l)
  [ "$got" -eq "$new" ] || { say "files: expected $new new files, received $got; nothing added" >&2; exit 1; }
  # Hard links (no second copy on disk), never over a file that is already there.
  cp -rl --update=none "$incoming/." "$copy/"
  rm -rf "$incoming"
fi

# --- Check: every file on the site must now be in the copy, with the same size.
(cd "$copy" && sh -c "$list") > "$tmp/copy"
missing=$(LC_ALL=C comm -23 "$tmp/site.names" <(cut -d' ' -f2- "$tmp/copy") | wc -l)
[ "$missing" -eq 0 ] || { say "files: $missing files are still not in the copy" >&2; exit 1; }
# Same name, other size: the file was changed on the site after it was copied.
# The copy keeps the first version; say so, because uploads are not meant to change.
changed=$(LC_ALL=C comm -23 <(LC_ALL=C sort "$tmp/site") <(LC_ALL=C sort "$tmp/copy") | wc -l)
[ "$changed" -eq 0 ] || say "WARNING: $changed files on the site differ from their copy (the copy was left as it is)"

say "backup ok: database $(du -h "backups/pns-$day.dump" | cut -f1); files $(wc -l < "$tmp/site.names") on the site, $new new, copy $(du -sh "$copy" | cut -f1); disk free $(df -Ph . | awk 'NR==2{print $4}')"
