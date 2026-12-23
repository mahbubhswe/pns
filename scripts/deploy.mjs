#!/usr/bin/env node
/*
  npm run deploy — ship the current commit to production (pns-bd.org).

  1. Checks: clean git tree, Docker running, server reachable, enough disk.
  2. Builds the image on this PC (linux/amd64) and loads it on the server.
  3. On the server: backup → set PNS_TAG → migrations → restart the app →
     health check. If the app does not come up, it goes back to the previous
     version (the database backup from this run stays in ~/pns/backups).
  4. Keeps only the new and the previous image (only the new one when the
     server has less than 5 GB free); checks https://pns-bd.org.

  Options:  --check         only run the checks; change nothing
            --allow-dirty   deploy uncommitted changes (tag ends in -dirty)
            --tag=<tag>     switch to an image that is already on the server
                            (e.g. a rollback), without building
  Env:      PNS_SERVER      default julkarnine@152.42.255.81
  See docs/DEPLOY-VPS.md.
*/
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream/promises";

const SERVER = process.env.PNS_SERVER || "julkarnine@152.42.255.81";
const SITE = "https://pns-bd.org";
const MIN_FREE_GB = 5; // the server also hosts DCU, whose deploys need ~4 GB
const allowDirty = process.argv.includes("--allow-dirty");
const checkOnly = process.argv.includes("--check");
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");

const step = msg => console.log(`\n=== ${msg}`);
const fail = msg => {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
};
const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, stdio: "inherit" });
function out(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: "utf8" });
  return { ok: r.status === 0, text: (r.stdout || "").trim(), err: (r.stderr || "").trim() };
}
const ssh = remote => out("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=15", SERVER, remote]);

// ---------------------------------------------------------------- 1. checks
step("Checks");
const dirty = out("git", ["status", "--porcelain"]).text;
if (dirty && !allowDirty && !checkOnly) fail("Uncommitted changes. Commit first (or use --allow-dirty).");
if (dirty) console.log("Note: there are uncommitted changes.");
const sha = out("git", ["rev-parse", "--short", "HEAD"]).text;
const tagArg = process.argv.find(a => a.startsWith("--tag="))?.slice(6);
const TAG = tagArg || sha + (dirty ? "-dirty" : "");
console.log(`Version: pns-app:${TAG}`);

if (!out("docker", ["info", "--format", "{{.ServerVersion}}"]).ok) fail("Docker is not running. Start Docker Desktop.");
const ping = ssh("echo ok");
if (ping.text !== "ok") fail(`Cannot reach ${SERVER} over SSH.\n${ping.err}`);

// In MB, then GB with one decimal: `df -BG` rounds up and would overstate it.
const freeGb = () => Math.floor(Number(ssh("df --output=avail -BM / | tail -1 | tr -dc 0-9").text) / 102.4) / 10;
const before = freeGb();
console.log(`Server disk free: ${before} GB`);

const current = ssh("grep '^PNS_TAG=' ~/pns/.env | cut -d= -f2").text;
console.log(`Live now: pns-app:${current || "?"}`);
const onServer = ssh(`docker image inspect pns-app:${TAG} >/dev/null 2>&1 && echo yes`).text === "yes";
const health = ssh("docker ps --filter name=pns- --format '{{.Names}}: {{.Status}}'").text;
console.log(health || "No PNS containers running!");
if (checkOnly) {
  console.log(`\n✔ Checks passed. \`npm run deploy\` would ${onServer ? "switch to" : "build, upload and switch to"} pns-app:${TAG}.`);
  process.exit(0);
}

// ------------------------------------------------------- 2. build and upload
if (tagArg && !onServer) fail(`pns-app:${TAG} is not on the server.`);
if (onServer) {
  console.log("This version is already on the server; skipping build and upload.");
} else {
  if (before < MIN_FREE_GB + 1) fail(`Only ${before} GB free on the server; need at least ${MIN_FREE_GB + 1} GB before uploading.`);

  step("Build (on this PC)");
  if (run("docker", ["buildx", "build", "--platform", "linux/amd64", "-t", `pns-app:${TAG}`, "--load", "."]).status !== 0) fail("Build failed.");

  step("Upload to the server");
  const dir = mkdtempSync(path.join(tmpdir(), "pns-deploy-"));
  const file = path.join(dir, "pns-app.tar.gz");
  try {
    const save = spawn("docker", ["save", `pns-app:${TAG}`], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
    await pipeline(save.stdout, createGzip(), createWriteStream(file));
    console.log(`Image: ${(statSync(file).size / 1024 / 1024).toFixed(0)} MB compressed`);
    if (run("scp", ["-q", file, `${SERVER}:pns/pns-app.tar.gz`]).status !== 0) fail("Upload failed.");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const load = ssh("gunzip -c ~/pns/pns-app.tar.gz | docker load; s=$?; rm -f ~/pns/pns-app.tar.gz; exit $s");
  console.log(load.text || load.err);
  if (!load.ok) fail("Loading the image on the server failed.");
  const after = freeGb();
  if (after < MIN_FREE_GB) {
    ssh(`docker rmi pns-app:${TAG}`);
    fail(`Only ${after} GB would be left on the server (minimum ${MIN_FREE_GB}). Removed the new image; nothing changed.`);
  }
}

// ------------------------------------------------------ 3. switch on server
step("Backup, migrate, restart (on the server)");
const remote = `
set -uo pipefail
cd ~/pns
TAG='${TAG}'
OLD=$(grep '^PNS_TAG=' .env | cut -d= -f2)
./backup.sh || { echo "Backup failed; nothing changed."; exit 1; }
rollback() { echo "!! $1 — going back to pns-app:$OLD"; sed -i "s/^PNS_TAG=.*/PNS_TAG=$OLD/" .env; docker compose up -d pns-app </dev/null; exit 2; }
sed -i "s/^PNS_TAG=.*/PNS_TAG=$TAG/" .env
# </dev/null everywhere: this script arrives on stdin, and docker would read
# (and swallow) the rest of it.
if ! mig=$(docker compose run -T --rm --no-deps pns-app npx prisma migrate deploy 2>&1 </dev/null); then echo "$mig"; rollback "migration failed"; fi
echo "$mig" | grep -vE '^npm notice' | tail -3
docker compose up -d pns-app </dev/null || rollback "could not start the app"
ok=0
for i in $(seq 1 30); do
  if docker exec pns-app node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))" </dev/null 2>/dev/null; then ok=1; break; fi
  sleep 2
done
[ "$ok" = 1 ] || rollback "app did not answer"
echo "pns-app:$TAG is running."
# Keep only the new and the previous version.
for t in $(docker images pns-app --format '{{.Tag}}' | grep -vx -e "$TAG" -e "$OLD"); do docker rmi "pns-app:$t" >/dev/null </dev/null && echo "removed old image pns-app:$t"; done
# Short on disk (the server is shared): drop the previous version too.
if [ "$OLD" != "$TAG" ] && [ "$(df --output=avail -BM / | tail -1 | tr -dc 0-9)" -lt ${MIN_FREE_GB * 1024} ]; then
  docker rmi "pns-app:$OLD" >/dev/null </dev/null && echo "low disk: removed previous image pns-app:$OLD (rollback now needs a new build)"
fi
df -h / | tail -1
`;
const sw = spawnSync("ssh", ["-o", "BatchMode=yes", SERVER, "bash -s"], { cwd: root, input: remote, encoding: "utf8", stdio: ["pipe", "inherit", "inherit"] });
if (sw.status === 2) fail(`Deploy failed and was rolled back to pns-app:${current}. Check: ssh ${SERVER} "docker logs pns-app --tail 50"`);
if (sw.status !== 0) fail("Deploy failed on the server (see above).");
// Never trust the exit code alone: the running container must use the new image.
const running = ssh("docker inspect pns-app -f '{{.Config.Image}}'").text;
if (running !== `pns-app:${TAG}`) fail(`The server reports success but pns-app runs ${running || "nothing"}, not pns-app:${TAG}. Check ~/pns/.env (PNS_TAG) and docker logs pns-app.`);

// ------------------------------------------------------------- 4. verify
step("Check the live site");
for (const p of ["/", "/admin/login"]) {
  try {
    const r = await fetch(SITE + p, { redirect: "manual" });
    console.log(`${r.status}  ${SITE}${p}`);
  } catch (e) {
    console.log(`??   ${SITE}${p}  (${e.message}; your PC's DNS may lag, try https://www.pns-bd.org)`);
  }
}
console.log(`\n✔ Deployed pns-app:${TAG} (was ${current}). Disk free: ${freeGb()} GB.`);
