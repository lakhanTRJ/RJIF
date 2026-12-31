#!/usr/bin/env bash
# Pass-label and coordinator Excel release. Applies only migration 053; preserves activation and deferred provider login emails.
set -euo pipefail
umask 077
[[ $EUID -eq 0 ]] || { echo "Run with sudo." >&2; exit 1; }
expected="${1:-}"
mode="${2:-check}"
[[ "$expected" =~ ^[a-f0-9]{40}$ ]] || { echo "Supply the full release SHA." >&2; exit 1; }
[[ "$mode" == check || "$mode" == deploy ]] || { echo "Mode must be check or deploy." >&2; exit 1; }
release="$(cd -- "$(dirname -- "$0")/.." && pwd -P)"
[[ "$release" == /srv/rjif/releases/* ]] || exit 1
previous="$(readlink -f /srv/rjif/current)"
[[ "$previous" == /srv/rjif/releases/* ]] || { echo "Unexpected current release path. Stopped." >&2; exit 1; }
baseline="$(runuser -u rjif -- git -C "$previous" rev-parse HEAD)"
[[ "$(runuser -u rjif -- git -C "$release" rev-parse HEAD)" == "$expected" ]] || { echo "Target SHA differs. Stopped." >&2; exit 1; }
case "$baseline" in
 1c60bcbedbd116ccc5bca9395e23deb543421945|4c509857be108965a9fd9af2bd4c073e64cfd984|d33b60f13f4c417c4cc6f3e9be818d912b8b7740|1c4a7f69fbc8061b920a075c61410242090b3c83) ;;
 *) echo "Current release differs from the reviewed event-management baselines. Stopped." >&2; exit 1 ;;
esac
for directory in "$previous" "$release"; do
 [[ -z "$(runuser -u rjif -- git -C "$directory" status --porcelain --untracked-files=no)" ]] || { echo "Tracked files differ in $directory. Inspect them before deployment." >&2; exit 1; }
done
runuser -u rjif -- git -C "$release" diff --quiet "$baseline" "$expected" -- package.json package-lock.json server/package.json client/package.json || { echo "Unexpected dependency changes. Stopped." >&2; exit 1; }
changed_migrations="$(runuser -u rjif -- git -C "$release" diff --name-only 1c4a7f69fbc8061b920a075c61410242090b3c83 "$expected" -- database/migrations)"
[[ "$changed_migrations" == database/migrations/053_participant_pass_labels.sql ]] || { echo "Expected only migration 053. Stopped." >&2; exit 1; }
runuser -u rjif -- git -C "$release" diff --quiet 4c509857be108965a9fd9af2bd4c073e64cfd984 "$expected" -- client/src/components/admin/ProviderAccounts.jsx client/src/components/admin/OperationsProviders.jsx server/src/operations/notifications.js || { echo "Provider email changes are not authorised for this release. Stopped." >&2; exit 1; }
test ! -f "$release/server/src/providerLoginEmail.js"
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
  if(file!=='053_participant_pass_labels.sql' && !done.has(file)) throw new Error('A required baseline migration is missing: '+file);
 }
 const [tables]=await db.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='participant_pass_labels'");
 if(!done.has('053_participant_pass_labels.sql') && tables.length) throw new Error('An untracked pass-label table exists. Inspect the partial migration before retrying.');
 if(done.has('053_participant_pass_labels.sql') && tables.length!==1) throw new Error('Pass-label migration marker and table differ.');
 console.log('Configuration, storage, native photos and baseline migrations passed. Migration 053: '+(done.has('053_participant_pass_labels.sql')?'already applied':'pending'));
} finally {await db.end();}
NODE
systemctl is-active --quiet rjif.service
echo "Current release: $baseline"
echo "Target release: $expected"
if [[ "$mode" == check ]]; then echo "Checks passed. No live changes made."; exit 0; fi
install -d -m 700 /var/backups/rjif
prefix="/var/backups/rjif/pass-labels-${expected:0:10}-$(date -u +%Y%m%d-%H%M%S)"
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
  echo "Previous application release restored. Additive schema was retained; no database or event settings were rolled back." >&2
 fi
 echo "Deployment stopped. Retained backup prefix: $prefix" >&2
 exit "$code"
}
trap rollback ERR
# Rehearse with the same MySQL runtime before pausing the live application.
rehearsal="rjif_labels_${expected:0:10}_$(date -u +%Y%m%d%H%M%S)"
[[ "$rehearsal" =~ ^rjif_labels_[a-f0-9]{10}_[0-9]{14}$ ]] || exit 1
existing="$(mysql --defaults-extra-file=/etc/mysql/debian.cnf -N -B -e "SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='$rehearsal'")"
[[ "$existing" == 0 ]]
mysqldump --defaults-extra-file=/etc/mysql/debian.cnf --single-transaction --no-tablespaces "$DB_NAME" > "$prefix.rehearsal.sql"
test -s "$prefix.rehearsal.sql"
mysql --defaults-extra-file=/etc/mysql/debian.cnf -e "CREATE DATABASE $rehearsal CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
mysql --defaults-extra-file=/etc/mysql/debian.cnf "$rehearsal" < "$prefix.rehearsal.sql"
done053="$(mysql --defaults-extra-file=/etc/mysql/debian.cnf -N -B "$rehearsal" -e "SELECT COUNT(*) FROM schema_migrations WHERE id='053_participant_pass_labels.sql'")"
if [[ "$done053" == 0 ]]; then
 mysql --defaults-extra-file=/etc/mysql/debian.cnf "$rehearsal" < database/migrations/053_participant_pass_labels.sql
fi
mysql --defaults-extra-file=/etc/mysql/debian.cnf "$rehearsal" -e "SELECT a.id,COALESCE(l.label,'Delegate') AS pass_label FROM order_attendees a LEFT JOIN participant_pass_labels l ON l.legacy_attendee_id=a.id LIMIT 0"
mysql --defaults-extra-file=/etc/mysql/debian.cnf -e "DROP DATABASE $rehearsal"
echo "Pass-label migration rehearsal passed."
paused=1
systemctl stop rjif.service
mysqldump --defaults-extra-file=/etc/mysql/debian.cnf --single-transaction --no-tablespaces "$DB_NAME" > "$prefix.database.sql"
test -s "$prefix.database.sql"
done053="$(mysql --defaults-extra-file=/etc/mysql/debian.cnf -N -B "$DB_NAME" -e "SELECT COUNT(*) FROM schema_migrations WHERE id='053_participant_pass_labels.sql'")"
if [[ "$done053" == 0 ]]; then
 mysql --defaults-extra-file=/etc/mysql/debian.cnf "$DB_NAME" < database/migrations/053_participant_pass_labels.sql
 mysql --defaults-extra-file=/etc/mysql/debian.cnf "$DB_NAME" -e "INSERT INTO schema_migrations(id) VALUES ('053_participant_pass_labels.sql')"
 echo "Applied 053_participant_pass_labels.sql using the maintenance account."
fi
runuser -u rjif -- node --input-type=module <<'NODEREAD'
import mysql from 'mysql2/promise';
import { config } from './server/src/config.js';
const db=await mysql.createConnection(config.db);
try {await db.query('SELECT legacy_attendee_id,participant_id,label FROM participant_pass_labels LIMIT 0');await db.query('SELECT order_id,coordinator_id FROM registration_coordination LIMIT 0');console.log('Application pass-label and coordinator read access passed.');} finally {await db.end();}
NODEREAD
ln -sfn "$release" /srv/rjif/current
systemctl start rjif.service
systemctl is-active --quiet rjif.service
curl --retry 5 --retry-all-errors --retry-delay 2 --connect-timeout 5 --max-time 10 --resolve retailjewellerindiaforum.com:443:127.0.0.1 -fsS https://retailjewellerindiaforum.com/api/ready
echo
trap - ERR
echo "Deployment complete: $expected"
echo "Backup prefix: $prefix"
echo "Pass labels and Coordinated by in registration Excel are available. Provider login-email changes are excluded. Existing event settings, activation and QR credentials are unchanged. Redownload PDFs after changing a label."
