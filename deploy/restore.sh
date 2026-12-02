#!/usr/bin/env bash
# Check or restore backups made by deploy/backup.sh.
#   bash deploy/restore.sh list              show the backups on this server
#   bash deploy/restore.sh test [STAMP]      prove a backup restores, in a throwaway database (live site untouched)
#   bash deploy/restore.sh restore STAMP     put the live site back to that backup (asks first; saves a copy of now)
# STAMP is the date part of the file name, e.g. 20261202-0230, or "latest".
set -euo pipefail
cd "$(dirname "$0")/.."
DEST=${BACKUP_DIR:-/var/backups/carematch}
C="bash deploy/compose.sh"
cmd=${1:-help}
stamp=${2:-latest}

pick() {
  local s=$1
  if [[ $s == latest ]]; then
    s=$(ls -1 "$DEST"/db-*.dump 2>/dev/null | sort | tail -1 | sed -E 's/.*db-(.*)\.dump/\1/')
    [[ -n $s ]] || { echo "No backups in $DEST yet. Make one with: bash deploy/backup.sh" >&2; exit 1; }
  fi
  [[ -f $DEST/db-$s.dump ]] || { echo "No backup called db-$s.dump. See them with: bash deploy/restore.sh list" >&2; exit 1; }
  echo "$s"
}

# Row counts that matter, for comparing a backup with the live site. $@ runs psql.
counts() {
  local label table n
  for pair in "staff accounts:StaffUser" "hiring roles:HiringRole" "candidates:RoleCandidate" "workers:Worker" "activity log entries:AuditEvent"; do
    label=${pair%%:*}; table=${pair##*:}
    n=$("$@" -At -c "SELECT count(*) FROM \"$table\"" 2>/dev/null) || n="(not in this backup)"
    echo "  $label: $n"
  done
}

case $cmd in
list)
  ls -lh "$DEST"/db-*.dump "$DEST"/videos-*.tgz 2>/dev/null | awk '{print $5"\t"$6" "$7" "$8"\t"$9}' || echo "No backups yet."
  [[ -f $DEST/last-success ]] && echo "Last complete backup: $(cat "$DEST/last-success")"
  ;;

test)
  s=$(pick "$stamp")
  name=carematch-restore-test-$$
  echo "Testing backup $s in a throwaway database (the live site is not touched)..."
  docker run -d --rm --name "$name" -e POSTGRES_PASSWORD=test -e POSTGRES_USER=carematch -e POSTGRES_DB=carematch postgres:16 > /dev/null
  trap 'docker rm -f "$name" > /dev/null 2>&1 || true' EXIT
  for _ in $(seq 60); do docker exec "$name" pg_isready -U carematch -d carematch -q 2>/dev/null && break; sleep 1; done
  sleep 2
  docker exec -i "$name" pg_restore -U carematch -d carematch --no-owner --exit-on-error < "$DEST/db-$s.dump"
  echo "Database restored. What it holds:"
  counts docker exec "$name" psql -U carematch -d carematch
  if [[ -f $DEST/videos-$s.tgz ]]; then
    n=$(tar -tzf "$DEST/videos-$s.tgz" | grep -vc '/$' || true)
    echo "  recordings: $n files, archive reads back fine"
  else
    echo "  recordings: no videos-$s.tgz found" >&2
  fi
  echo "PASS: backup $s restores cleanly."
  ;;

restore)
  [[ ${2:-} ]] || { echo "Say which backup, e.g.: bash deploy/restore.sh restore latest   (see: bash deploy/restore.sh list)" >&2; exit 1; }
  s=$(pick "$stamp")
  echo "This puts the live site back to backup $s. Anything changed since then is replaced"
  echo "(a backup of the site as it is now is made first, so this can be undone)."
  read -rp "Type RESTORE to go ahead: " ok
  [[ $ok == RESTORE ]] || { echo "Stopped. Nothing changed."; exit 1; }

  echo "1/5 Saving a backup of the site as it is now..."
  bash deploy/backup.sh
  echo "2/5 Stopping the app..."
  $C stop app
  echo "3/5 Restoring the database..."
  $C exec -T db psql -U carematch -d carematch -q -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
  $C exec -T db pg_restore -U carematch -d carematch --no-owner --exit-on-error < "$DEST/db-$s.dump"
  echo "4/5 Restoring recordings..."
  if [[ -f $DEST/videos-$s.tgz ]]; then
    $C run --rm --no-deps -T --entrypoint sh app -c 'find /data/videos -mindepth 1 -delete && tar -C /data -xzf -' < "$DEST/videos-$s.tgz"
  else
    echo "   no videos-$s.tgz, recordings left as they are"
  fi
  echo "5/5 Starting the app and bringing the tables up to this version..."
  $C up -d app
  $C exec -T app npx prisma db push --skip-generate
  echo "Done. The site is back to backup $s. It now holds:"
  counts $C exec -T db psql -U carematch -d carematch
  ;;

*)
  sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'
  ;;
esac
