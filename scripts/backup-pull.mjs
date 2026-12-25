#!/usr/bin/env node
/*
  npm run backup — make a fresh production backup and copy it to this PC.

  The server backs itself up every night: a database dump a day (14 days kept)
  and one copy of the uploaded files that only ever gains files. Those copies
  sit on the same server, so this command keeps them somewhere else too: it
  runs the server's backup now, downloads the newest database dump, and adds
  to backups/server/files/ the files that are not on this PC yet (the first
  run downloads everything; later runs only what is new). Nothing already on
  this PC is overwritten or deleted. backups/ is not committed to git.

  Env:  PNS_SERVER   default julkarnine@152.42.255.81
  Restore steps: docs/DEPLOY-VPS.md.
*/
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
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
const made = ssh("$HOME/pns/backup.sh >> $HOME/pns/backups/backup.log 2>&1 && ls -t $HOME/pns/backups/pns-*.dump | head -1");
if (!made.ok || !made.text) fail(`The server backup failed. See ~/pns/backups/backup.log on the server.\n${made.err}`);

console.log("=== Database");
mkdirSync(dest, { recursive: true });
{
  const name = path.posix.basename(made.text);
  const r = spawnSync("scp", [...SSH, `${SERVER}:${made.text}`, path.join(dest, name)], { stdio: "inherit" });
  if (r.status !== 0) fail(`Could not download ${name}.`);
  const size = statSync(path.join(dest, name)).size;
  if (size < 1024) fail(`${name} is only ${size} bytes: the backup looks empty.`);
  console.log(`${name}  ${(size / 1024 / 1024).toFixed(1)} MB`);
}

console.log("=== Files");
const REMOTE_FILES = "$HOME/pns/backups/files";
const filesDest = path.join(dest, "files");
mkdirSync(filesDest, { recursive: true });
const listed = ssh(`cd ${REMOTE_FILES} && find public/uploads storage/private -type f`);
if (!listed.ok) fail(`Could not list the files on the server.\n${listed.err}`);
const onServer = listed.text.split("\n").map(s => s.trim()).filter(Boolean);

/** Every file under `dir`, as forward-slash paths relative to it. */
function walk(dir, prefix = "") {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name), `${prefix}${e.name}/`) : [`${prefix}${e.name}`]));
}
const here = new Set(walk(filesDest));
const missing = onServer.filter(f => !here.has(f));
console.log(`${onServer.length} on the server, ${missing.length} to download`);

if (missing.length > 0) {
  // One stream: the server packs only the missing files, this PC unpacks them (never over a file that is here).
  await new Promise((resolve, reject) => {
    const pack = spawn("ssh", [...SSH, SERVER, `tar -C ${REMOTE_FILES} -cf - --no-recursion -T -`], { stdio: ["pipe", "pipe", "inherit"] });
    const unpack = spawn("tar", ["-xkf", "-", "-C", filesDest], { stdio: ["pipe", "inherit", "inherit"] });
    pack.stdout.pipe(unpack.stdin);
    pack.stdin.end(missing.join("\n") + "\n");
    let packed = null;
    pack.on("error", reject);
    unpack.on("error", reject);
    pack.on("close", code => (packed = code));
    unpack.on("close", code => (code === 0 && packed === 0 ? resolve() : reject(new Error(`download stopped (server ${packed}, unpack ${code})`))));
  }).catch(err => fail(`Could not download the files: ${err.message}. Run the command again; it continues where it stopped.`));
  const now = new Set(walk(filesDest));
  const still = onServer.filter(f => !now.has(f)).length;
  if (still > 0) fail(`${still} files are still missing on this PC. Run the command again.`);
}
console.log(`\n✔ Saved in ${dest}`);
