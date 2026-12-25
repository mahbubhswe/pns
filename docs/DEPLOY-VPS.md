# Deploying PNS on the shared server

PNS runs in Docker on the DigitalOcean droplet that also hosts DCU
(`152.42.255.81`, SSH user `julkarnine`). It is kept separate from DCU:

| | PNS |
|---|---|
| Folder | `~/pns` (compose file, `.env`, `pgdata/`, `uploads/`, `private/`, `backups/`) |
| Containers | `pns-app` (Next.js standalone), `pns-db` (PostgreSQL 17), `pns-tunnel` (cloudflared) |
| Networks | `pns_internal` (internal) and `pns_edge` (tunnel's way out) |
| Ports | none published; PNS's own Cloudflare Tunnel (`pns-tunnel`) forwards to `pns-app:3000` |
| Memory cap | app 1 GB, database 768 MB; logs capped at 30 MB each |

Do not touch the DCU containers, Nginx Proxy Manager's existing hosts, or run
`docker system/image/volume prune`. The disk is nearly full: check `df -h /`
before and after every change and keep at least 5 GB free.

## Release a new version

From this PC (Docker Desktop running, SSH key for the server), after the
change is committed:

```bash
npm run deploy:check     # checks only: git, Docker, SSH, disk, containers
npm run deploy           # ship the current commit to pns-bd.org
```

`scripts/deploy.mjs` builds `pns-app:<git-sha>` here, uploads and loads it,
then on the server runs `backup.sh`, sets `PNS_TAG`, applies migrations,
restarts the app and waits for it to answer. If it does not come up it goes
back to the previous tag (a migration is not undone; the backup from that run
is in `~/pns/backups`). It keeps only the new and the previous image, and
refuses to run with uncommitted changes or less than 5 GB free.

Manual rollback: on the server set the previous `PNS_TAG` in `~/pns/.env` and
run `docker compose up -d pns-app`.

## First install (done 2026-12-22)

1. `mkdir -p ~/pns/{pgdata,uploads,private,backups}`; copy
   `deploy/server/docker-compose.yml` and `deploy/server/backup.sh` there.
2. `.env` (chmod 600) with `PNS_TAG`, `POSTGRES_USER/DB/PASSWORD`,
   `DATABASE_URL=postgresql://pns:<pw>@pns-db:5432/pns?schema=public`,
   `JWT_SECRET` (`openssl rand -base64 48`), `NEXT_PUBLIC_APP_URL`,
   `NEXT_PUBLIC_SITE_URL`, `CORS_ALLOW_ORIGIN` = `https://pns-bd.org`, and
   empty Blob tokens (files stay on the server).
3. Let the app's user (uid 1001) own the file folders:
   `docker run --rm --user root -v "$PWD/uploads:/u" -v "$PWD/private:/p" pns-app:<tag> chown 1001:1001 /u /p`
4. `docker compose up -d pns-db`, then
   `docker compose run --rm --no-deps pns-app npx prisma migrate deploy`, then
   `docker compose up -d` (app and tunnel).
5. Cron: `15 2 * * * $HOME/pns/backup.sh >> $HOME/pns/backups/backup.log 2>&1`

## Domain (Cloudflare Tunnel)

Nginx Proxy Manager is not used. Cloudflare Zero Trust → Networks → Tunnels →
`pns` → Routes → published applications `pns-bd.org` and `www.pns-bd.org`, both
to `http://pns-app:3000` (Cloudflare creates the DNS records and the HTTPS
certificate). The tunnel token is in `~/pns/tunnel.env` (chmod 600,
`TUNNEL_TOKEN=...`); rotate it in the tunnel's page if it ever leaks.

## First admin

On an empty database `/admin/login` leads to `/admin/setup`, open to anyone
until the first admin exists (done on 2026-12-23 through that page). To create
one from the server instead:

```bash
cd ~/pns
docker compose exec -e ADMIN_EMAIL=<email> -e ADMIN_PASSWORD="$(openssl rand -base64 18 | tee admin-initial.txt)" pns-app node scripts/seed-admin.js
chmod 600 admin-initial.txt            # read it once, change the password after login, delete the file
```

## Backups

**Copy off the server:** `npm run backup` runs the server backup now and
downloads the newest database dump and the uploaded files that are not on this
PC yet into `backups/server/`. The nightly copies live on the same server as the site, so run this
regularly (e.g. weekly) and before anything risky.

`backup.sh` writes `backups/pns-<date>.dump` (pg_dump custom format, 14 days
kept) and keeps ONE copy of the uploads and personal documents in
`backups/files/`. Uploaded files never change, so each run only adds the files
that are not in the copy yet; nothing in the copy is overwritten or deleted,
so a file removed or damaged on the site stays whole there. Each run checks
that every file on the site is in the copy and writes one line to
`backups/backup.log`; a `WARNING` there means files on the site no longer match
their copy. It refuses to run with under 3 GB free.

Restore into an empty database:

```bash
docker exec -i pns-db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < backups/pns-DATE.dump
tar -C backups/files -cf - public/uploads storage/private | docker exec -i pns-app tar -C /app -xf -
```

## Useful commands (in ~/pns)

```bash
docker compose ps
docker logs -f pns-app
docker compose restart pns-app
docker exec -it pns-db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'
```
