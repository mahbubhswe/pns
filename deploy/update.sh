#!/usr/bin/env bash
# Update PNS to the latest code on main: backup → pull → build → migrate → restart.
# Run as the pns user from anywhere:  /srv/pns/app/deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."

./deploy/backup.sh
git pull --ff-only
docker compose -p pns build app migrate
docker compose -p pns run --rm migrate
docker compose -p pns up -d app
# Remove only this project's old, untagged images (never other apps' images).
docker image prune -f --filter "label=com.docker.compose.project=pns" >/dev/null || true
sleep 5
curl -fsS -o /dev/null -w "PNS is up: HTTP %{http_code}\n" http://127.0.0.1:3100/
