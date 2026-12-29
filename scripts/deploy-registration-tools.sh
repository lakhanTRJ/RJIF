#!/usr/bin/env bash
# Code-only update from the installed event-management release. Never changes edition activation or schema.
set -euo pipefail
umask 077
[[ $EUID -eq 0 ]] || { echo "Run with sudo." >&2; exit 1; }
expected="${1:-}"
mode="${2:-check}"
[[ "$expected" =~ ^[a-f0-9]{40}$ ]] || { echo "Supply the full release SHA." >&2; exit 1; }
[[ "$mode" == check || "$mode" == deploy ]] || { echo "Mode must be check or deploy." >&2; exit 1; }
release="$(cd -- "$(dirname -- "$0")/.." && pwd -P)"
[[ "$release" == /srv/rjif/releases/* ]] || exit 1
baseline="1c60bcbedbd116ccc5bca9395e23deb543421945"
previous="$(readlink -f /srv/rjif/current)"
[[ "$(runuser -u rjif -- git -C "$release" rev-parse HEAD)" == "$expected" ]] || { echo "Target SHA differs. Stopped." >&2; exit 1; }
[[ "$(runuser -u rjif -- git -C "$previous" rev-parse HEAD)" == "$baseline" ]] || { echo "Current release differs from the expected event-management baseline. Stopped." >&2; exit 1; }
for directory in "$previous" "$release"; do
 [[ -z "$(runuser -u rjif -- git -C "$directory" status --porcelain --untracked-files=no)" ]] || { echo "Tracked files differ in $directory. Inspect them before deployment." >&2; exit 1; }
done
runuser -u rjif -- git -C "$release" diff --quiet "$baseline" "$expected" -- database/migrations package.json package-lock.json server/package.json client/package.json || { echo "This code-only helper cannot apply schema or dependency changes." >&2; exit 1; }
test -f "$release/client/dist/index.html"
set -a
source /etc/rjif/rjif.env
set +a
[[ "${NODE_ENV:-}" == production && "${DB_NAME:-}" == rjif_staging && "${DB_PORT:-3306}" == 3306 && "${EVENT_OPERATIONS_ENABLED:-}" == true ]] || { echo "Unexpected production settings. Nothing changed." >&2; exit 1; }
[[ "${DB_HOST:-}" == 127.0.0.1 || "${DB_HOST:-}" == localhost ]] || exit 1
cd "$release"
runuser -u rjif -- node --input-type=module <<'NODE'
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import mysql from 'mysql2/promise';
import sharp from 'sharp';
import { config, assertProductionConfig } from './server/src/config.js';
assertProductionConfig();
await fs.access(config.uploadDir, constants.R_OK | constants.W_OK);
await sharp({create:{width:8,height:8,channels:3,background:'#c91622'}}).jpeg().toBuffer();
const db=await mysql.createConnection(config.db);
try {
 const [rows]=await db.query('SELECT id FROM schema_migrations');
 const done=new Set(rows.map(row=>row.id));
 for(const file of (await fs.readdir('database/migrations')).filter(name=>name.endsWith('.sql'))) {
  if(!done.has(file)) throw new Error('A required database migration is missing: '+file);
 }
 console.log('Configuration, storage, native photos and existing migrations passed.');
} finally {await db.end();}
NODE
systemctl is-active --quiet rjif.service
echo "Current release: $baseline"
echo "Target release: $expected"
if [[ "$mode" == check ]]; then echo "Checks passed. No live changes made."; exit 0; fi
install -d -m 700 /var/backups/rjif
prefix="/var/backups/rjif/registration-tools-${expected:0:10}-$(date -u +%Y%m%d-%H%M%S)"
install -m 600 -o root -g root /etc/rjif/rjif.env "$prefix.env"
printf '%s\n' "$previous" > "$prefix.previous-release"
paused=0
rollback() {
 code=$?
 trap - ERR
 if [[ "$paused" == 1 ]]; then
  systemctl stop rjif.service || true
  ln -sfn "$previous" /srv/rjif/current
  systemctl start rjif.service || true
  echo "Previous application release restored. No database or event settings were rolled back." >&2
 fi
 echo "Deployment stopped. Retained backup prefix: $prefix" >&2
 exit "$code"
}
trap rollback ERR
paused=1
systemctl stop rjif.service
mysqldump --defaults-extra-file=/etc/mysql/debian.cnf --single-transaction --no-tablespaces "$DB_NAME" > "$prefix.database.sql"
test -s "$prefix.database.sql"
ln -sfn "$release" /srv/rjif/current
systemctl start rjif.service
systemctl is-active --quiet rjif.service
curl --retry 5 --retry-all-errors --retry-delay 2 --connect-timeout 5 --max-time 10 --resolve retailjewellerindiaforum.com:443:127.0.0.1 -fsS https://retailjewellerindiaforum.com/api/ready
echo
trap - ERR
echo "Deployment complete: $expected"
echo "Backup prefix: $prefix"
echo "Delegate import picker and name correction are available. Existing edition activation is unchanged."
