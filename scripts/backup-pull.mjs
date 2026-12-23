#!/usr/bin/env node
/*
  npm run backup — make a fresh production backup and copy it to this PC.

  The server already backs itself up every night (database + uploaded files,
  14 days kept in ~/pns/backups). Those copies sit on the same server, so this
  command keeps one somewhere else: it runs the server's backup now and
  downloads the result into backups/server/ (not committed to git).

  Env:  PNS_SERVER   default julkarnine@152.42.255.81
  Restore steps: docs/DEPLOY-VPS.md.
*/
import { spawnSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";

const SERVER = process.env.PNS_SERVER || "julkarnine@152.42.255.81";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const dest = path.join(root, "backups", "server");
const SSH = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=15"];
const fail = msg => {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
};
const ssh = remote => {
  const r = spawnSync("ssh", [...SSH, SERVER, remote], { encoding: "utf8" });
  return { ok: r.status === 0, text: (r.stdout || "").trim(), err: (r.stderr || "").trim() };
};

console.log("=== Back up on the server");
const made = ssh("$HOME/pns/backup.sh >> $HOME/pns/backups/backup.log 2>&1 && ls -t $HOME/pns/backups/pns-*.dump | head -1 && ls -t $HOME/pns/backups/files-*.tar.gz | head -1");
if (!made.ok) fail(`The server backup failed. See ~/pns/backups/backup.log on the server.\n${made.err}`);
const files = made.text.split("\n").map(s => s.trim()).filter(Boolean);
if (files.length !== 2) fail("The server did not report both backup files (database and uploads).");

console.log("=== Download");
mkdirSync(dest, { recursive: true });
for (const remote of files) {
  const name = path.posix.basename(remote);
  const r = spawnSync("scp", [...SSH, `${SERVER}:${remote}`, path.join(dest, name)], { stdio: "inherit" });
  if (r.status !== 0) fail(`Could not download ${name}.`);
  const size = statSync(path.join(dest, name)).size;
  if (size < 1024) fail(`${name} is only ${size} bytes: the backup looks empty.`);
  console.log(`${name}  ${(size / 1024 / 1024).toFixed(1)} MB`);
}
console.log(`\n✔ Saved in ${dest}`);
