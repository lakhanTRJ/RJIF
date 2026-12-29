#!/usr/bin/env bash
# First production release of event operations. Does not seed data or activate editions.
set -euo pipefail
umask 077

if [[ $EUID -ne 0 ]]; then echo "Run this helper with sudo." >&2; exit 1; fi
expected_sha="${1:-}"
mode="${2:-check}"
[[ "$expected_sha" =~ ^[a-f0-9]{40}$ ]] || { echo "Supply the full reviewed release SHA." >&2; exit 1; }
[[ "$mode" == check || "$mode" == deploy ]] || { echo "Mode must be check or deploy." >&2; exit 1; }
release_dir="$(cd -- "$(dirname -- "$0")/.." && pwd -P)"
[[ "$release_dir" == /srv/rjif/releases/* ]] || { echo "Release must be inside /srv/rjif/releases/." >&2; exit 1; }
actual_sha="$(runuser -u rjif -- git -C "$release_dir" rev-parse HEAD)"
[[ "$actual_sha" == "$expected_sha" ]] || { echo "Release SHA does not match." >&2; exit 1; }
[[ -z "$(runuser -u rjif -- git -C "$release_dir" status --porcelain --untracked-files=no)" ]] || { echo "Release has modified tracked files. Stopped." >&2; exit 1; }
previous="$(readlink -f /srv/rjif/current)"
current_sha="$(runuser -u rjif -- git -C "$previous" rev-parse HEAD)"
case "$current_sha" in
 2dacab2d8b5ae1d493de19b51cb3947547f9bd16|95ec2db5f34ca72cefdc59eca8418bcfa5f4d616) ;;
 *) echo "Unexpected current release: $current_sha. Nothing changed." >&2; exit 1 ;;
esac
[[ -z "$(runuser -u rjif -- git -C "$previous" status --porcelain --untracked-files=no)" ]] || { echo "Current release has local edits. Preserve them before deployment." >&2; exit 1; }
test -f /etc/rjif/rjif.env
test -f "$release_dir/client/dist/index.html"
set -a
source /etc/rjif/rjif.env
set +a
[[ "${NODE_ENV:-}" == production ]] || { echo "NODE_ENV must be production." >&2; exit 1; }
[[ "${DB_NAME:-}" == rjif_staging ]] || { echo "Unexpected production database. Stopped." >&2; exit 1; }
[[ "${DB_HOST:-}" == 127.0.0.1 || "${DB_HOST:-}" == localhost ]] || { echo "This helper requires the existing local MySQL server." >&2; exit 1; }
[[ "${DB_PORT:-3306}" == 3306 ]] || { echo "Unexpected MySQL port." >&2; exit 1; }
upload_dir="$(realpath -e -- "${UPLOAD_DIR:?UPLOAD_DIR is required}")"
[[ "$upload_dir" == /srv/rjif/* && "$upload_dir" != /srv/rjif/releases/* && "$upload_dir" != /srv/rjif/current/* ]] || { echo "UPLOAD_DIR must be persistent and outside releases." >&2; exit 1; }
private_dir="$(dirname -- "$upload_dir")/event-operations-private"
[[ ! -L "$private_dir" ]] || { echo "Private storage must not be a symlink." >&2; exit 1; }
cd "$release_dir"
runuser -u rjif -- node server/scripts/operations-release-check.js
systemctl is-active --quiet rjif.service
printf 'Current release: %s
Target release: %s
' "$current_sha" "$actual_sha"
if [[ "$mode" == check ]]; then echo "Checks passed. No production changes made."; exit 0; fi

release_stamp="$(date -u +%Y%m%d-%H%M%S)"
backup_prefix="/var/backups/rjif/event-operations-${expected_sha:0:10}-$release_stamp"
rehearsal_db="rjif_rehearsal_${expected_sha:0:10}_$(date -u +%Y%m%d%H%M%S)"
[[ "$rehearsal_db" =~ ^rjif_rehearsal_[a-f0-9]{10}_[0-9]{14}$ ]] || exit 1
install -d -m 700 /var/backups/rjif
install -m 600 -o root -g root /etc/rjif/rjif.env "$backup_prefix.env"
printf '%s
' "$previous" > "$backup_prefix.previous-release"
service_paused=0
switched=0
env_updated=0
phase="database rehearsal"
rollback() {
 failure_code=$?
 trap - ERR
 echo "Deployment failed during $phase." >&2
 if [[ "$service_paused" == 1 || "$switched" == 1 ]]; then
  systemctl stop rjif.service || true
  if [[ "$env_updated" == 1 ]]; then install -m 600 -o root -g root "$backup_prefix.env" /etc/rjif/rjif.env; fi
  ln -sfn "$previous" /srv/rjif/current
  systemctl start rjif.service || true
  echo "Previous application release restored. Additive schema changes were retained." >&2
 else echo "Live application release was not switched." >&2
 fi
 echo "Keep backups at $backup_prefix; do not blindly restore a database after new payments." >&2
 exit "$failure_code"
}
trap rollback ERR

# Rehearse against a temporary database while the old application keeps serving.
mysqldump --defaults-extra-file=/etc/mysql/debian.cnf --single-transaction --no-tablespaces "$DB_NAME" > "$backup_prefix.rehearsal.sql"
test -s "$backup_prefix.rehearsal.sql"
existing_clone="$(mysql --defaults-extra-file=/etc/mysql/debian.cnf -N -B -e "SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='$rehearsal_db'")"
[[ "$existing_clone" == 0 ]]
mysql --defaults-extra-file=/etc/mysql/debian.cnf -e "CREATE DATABASE \`$rehearsal_db\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
mysql --defaults-extra-file=/etc/mysql/debian.cnf "$rehearsal_db" < "$backup_prefix.rehearsal.sql"
for migration_file in "$release_dir"/database/migrations/*.sql; do
 migration_name="$(basename -- "$migration_file")"
 [[ "$migration_name" =~ ^[0-9]{3}_[a-zA-Z0-9_]+\.sql$ ]]
 completed="$(mysql --defaults-extra-file=/etc/mysql/debian.cnf -N -B "$rehearsal_db" -e "SELECT COUNT(*) FROM schema_migrations WHERE id='$migration_name'")"
 if [[ "$completed" == 0 ]]; then
  mysql --defaults-extra-file=/etc/mysql/debian.cnf "$rehearsal_db" < "$migration_file"
  mysql --defaults-extra-file=/etc/mysql/debian.cnf "$rehearsal_db" -e "INSERT INTO schema_migrations(id) VALUES ('$migration_name')"
  echo "Rehearsed $migration_name"
 fi
done
mysql --defaults-extra-file=/etc/mysql/debian.cnf "$rehearsal_db" -e "SELECT COUNT(*) AS valid_passes FROM ops_valid_passes; SELECT COUNT(*) AS effective_attendance FROM ops_effective_attendance"
mysql --defaults-extra-file=/etc/mysql/debian.cnf -e "DROP DATABASE \`$rehearsal_db\`"
echo "Production-version migration rehearsal passed."

# Freeze only RJIF for a consistent final database/media backup and migration.
phase="backup and live migrations"
service_paused=1
systemctl stop rjif.service
mysqldump --defaults-extra-file=/etc/mysql/debian.cnf --single-transaction --no-tablespaces "$DB_NAME" > "$backup_prefix.database.sql"
test -s "$backup_prefix.database.sql"
media_paths=("${upload_dir#/}")
for candidate in "$private_dir" "$(dirname -- "$upload_dir")/service-provider-private"; do
 if [[ -d "$candidate" ]]; then media_paths+=("${candidate#/}"); fi
done
tar -C / -czf "$backup_prefix.media.tar.gz" -- "${media_paths[@]}"
test -s "$backup_prefix.media.tar.gz"
install -d -o rjif -g rjif -m 750 "$private_dir"
set_flag() {
 python3 - "$1" <<'PYFLAG'
import re,sys
from pathlib import Path
value=sys.argv[1]
assert value in ('true','false')
p=Path('/etc/rjif/rjif.env')
lines=[line for line in p.read_text().splitlines() if not re.match(r'^\s*(?:export\s+)?EVENT_OPERATIONS_ENABLED\s*=',line)]
p.write_text('\n'.join(lines)+'\nEVENT_OPERATIONS_ENABLED='+value+'\n')
PYFLAG
}
env_updated=1
set_flag false
export EVENT_OPERATIONS_ENABLED=false
runuser -u rjif -- npm run migrate -w server

ready() {
 curl --retry 5 --retry-all-errors --retry-delay 2 --connect-timeout 5 --max-time 10 --resolve retailjewellerindiaforum.com:443:127.0.0.1 -fsS https://retailjewellerindiaforum.com/api/ready
 echo
}
phase="code switch"
ln -sfn "$release_dir" /srv/rjif/current
switched=1
systemctl start rjif.service
systemctl is-active --quiet rjif.service
ready
phase="feature enablement"
set_flag true
systemctl restart rjif.service
systemctl is-active --quiet rjif.service
ready
ops_status="$(curl --connect-timeout 5 --max-time 10 --resolve retailjewellerindiaforum.com:443:127.0.0.1 -sS -o /dev/null -w '%{http_code}' https://retailjewellerindiaforum.com/api/ops/admin/editions)"
[[ "$ops_status" == 401 ]]
trap - ERR
echo "Deployment complete: $expected_sha"
echo "Backup prefix: $backup_prefix"
echo "Event operations, provider form links and registration search are available in admin."
echo "No demo accounts were created. Configure/import your event edition before operational cutover."
