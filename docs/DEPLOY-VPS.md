# Deploying PNS on our own server (VPS)

PNS runs in Docker on a server that also hosts other apps (DCU). It is kept
fully separate from them:

| | PNS |
|---|---|
| Linux user | `pns` |
| Folder | `/srv/pns/app` (code), `/srv/pns/backups` |
| Docker project | `pns` — always pass `-p pns` |
| Network | its own; the database is on an internal network with no outside access |
| Database | its own PostgreSQL 17 container (volume `pns_db`) |
| Files | volumes `pns_uploads` (public) and `pns_private` (NID, proofs, receipts) |
| Port | `127.0.0.1:3100` only; the host's nginx forwards `pns-bd.org` to it |
| Memory cap | app 1 GB, database 768 MB |

```
Cloudflare (proxied, SSL Full strict)
   → host nginx  (deploy/nginx/pns-bd.org.conf, Cloudflare Origin Certificate)
   → 127.0.0.1:3100  pns-app  (Next.js standalone)
   → pns-db  (PostgreSQL, internal network)
```

Never run `docker system prune` or `docker volume prune` on this server: they
would also remove other apps' images and volumes.

## First install

Run step 0 first and check that ports 80/443 belong to a host nginx. If
another proxy (Traefik, Caddy, nginx in a container) owns them, add the PNS
route there instead of step 6.

```bash
# 0. What is in front of the other sites (read-only)
sudo ss -tlnp | grep -E ':80 |:443 '
docker ps --format '{{.Names}}  {{.Image}}  {{.Ports}}'

# 1. User and folders
sudo adduser --disabled-password --gecos "" pns
sudo usermod -aG docker pns
sudo mkdir -p /srv/pns/backups && sudo chown -R pns:pns /srv/pns

# 2. Code (GitHub deploy key, read-only)
sudo -iu pns
ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519 -C pns-deploy
cat ~/.ssh/id_ed25519.pub      # GitHub → repo → Settings → Deploy keys → Add
git clone git@github.com:mahbubhswe/pns.git /srv/pns/app
cd /srv/pns/app

# 3. Secrets
cp .env.production.example .env.production && chmod 600 .env.production
openssl rand -base64 32 | tr -d '/+=' | cut -c1-32   # → POSTGRES_PASSWORD (also in DATABASE_URL)
openssl rand -base64 48                              # → JWT_SECRET
nano .env.production

# 4. Build, create tables, start
docker compose -p pns build app migrate
docker compose -p pns up -d db
docker compose -p pns run --rm migrate
docker compose -p pns up -d app
curl -I http://127.0.0.1:3100/        # 200
exit                                   # back to the admin user

# 5. Cloudflare Origin Certificate
#    Cloudflare → pns-bd.org → SSL/TLS → Origin Server → Create certificate
#    (hosts: pns-bd.org, *.pns-bd.org; 15 years). Paste the two parts:
sudo mkdir -p /etc/ssl/pns
sudo nano /etc/ssl/pns/origin.pem     # certificate
sudo nano /etc/ssl/pns/origin.key     # private key
sudo chmod 600 /etc/ssl/pns/origin.key

# 6. nginx site (adds one file; other sites are untouched)
sudo bash /srv/pns/app/deploy/cloudflare-ips.sh
sudo cp /srv/pns/app/deploy/nginx/pns-bd.org.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/pns-bd.org.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# 7. Daily backup (as pns)
sudo -iu pns crontab -e
#   15 2 * * *  /srv/pns/app/deploy/backup.sh >> /srv/pns/backups/backup.log 2>&1
```

Then in Cloudflare:

- DNS: `A pns-bd.org → server IP` and `CNAME www → pns-bd.org`, both
  **Proxied** (orange).
- SSL/TLS → Overview: **Full (strict)**.

Open `https://pns-bd.org/admin/login`. On an empty database it goes to
`/admin/setup`, where the first Super Admin is created. Then set up the site
from the dashboard: settings, email, payment gateway (Moneybag), ledger heads
and fund accounts.

## Updating

```bash
sudo -iu pns /srv/pns/app/deploy/update.sh
```

Runs a backup, pulls `main`, builds, applies migrations and restarts the app.

## Useful commands (as pns, in /srv/pns/app)

```bash
docker compose -p pns ps
docker compose -p pns logs -f app
docker compose -p pns restart app
docker compose -p pns exec db psql -U pns pns     # database shell
```

## Restore a backup

```bash
cd /srv/pns/app
gunzip -c /srv/pns/backups/DATE/db.sql.gz | docker compose -p pns exec -T db psql -U pns pns
docker compose -p pns exec -T app tar -C /app -xzf - < /srv/pns/backups/DATE/files.tar.gz
```

Restore the database into an empty database (fresh volume) to avoid conflicts.
