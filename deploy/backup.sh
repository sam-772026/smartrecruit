#!/usr/bin/env bash
# Daily backup: the database and the recordings, kept in /var/backups/carematch.
#   bash deploy/backup.sh            make a backup now
# Settings (optional, in deploy/.env):
#   BACKUP_KEEP_DAYS=14              how many days of backups to keep on this server
#   BACKUP_REMOTE=offsite:carematch  also copy each backup off the server with rclone (see deploy/README.md)
#   BACKUP_REMOTE_KEEP_DAYS=30       how many days to keep off the server
set -euo pipefail
cd "$(dirname "$0")/.."
DEST=${BACKUP_DIR:-/var/backups/carematch}
setting() { grep -m1 "^$1=" deploy/.env 2>/dev/null | cut -d= -f2- | tr -d "'\"" || true; }
KEEP=$(setting BACKUP_KEEP_DAYS); KEEP=${KEEP:-14}
REMOTE=$(setting BACKUP_REMOTE)
RKEEP=$(setting BACKUP_REMOTE_KEEP_DAYS); RKEEP=${RKEEP:-30}
C="bash deploy/compose.sh"
STAMP=$(date +%Y%m%d-%H%M)

mkdir -p "$DEST" && chmod 700 "$DEST"
exec 9>"$DEST/.lock"
flock -n 9 || { echo "Another backup is running; skipping."; exit 0; }
umask 077

# Database: written to a temporary name, checked, then renamed, so a half-written file is never kept.
$C exec -T db pg_dump -U carematch -Fc carematch > "$DEST/db-$STAMP.dump.part"
[[ -s $DEST/db-$STAMP.dump.part ]] || { echo "ERROR: the database backup is empty." >&2; exit 1; }
$C exec -T db pg_restore --list < "$DEST/db-$STAMP.dump.part" > /dev/null || { echo "ERROR: the database backup can't be read back." >&2; exit 1; }
mv "$DEST/db-$STAMP.dump.part" "$DEST/db-$STAMP.dump"

# Recordings.
$C exec -T app tar -C /data -czf - videos > "$DEST/videos-$STAMP.tgz.part"
gzip -t "$DEST/videos-$STAMP.tgz.part" || { echo "ERROR: the recordings backup is damaged." >&2; exit 1; }
mv "$DEST/videos-$STAMP.tgz.part" "$DEST/videos-$STAMP.tgz"

# Keep the last $KEEP days here; leftover partial files are cleared too.
find "$DEST" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'videos-*.tgz' -o -name '*.part' \) -mtime +"$KEEP" -delete
find "$DEST" -maxdepth 1 -type f -name '*.part' -mmin +240 -delete

echo "$(date '+%F %T') backup OK: db-$STAMP.dump ($(du -h "$DEST/db-$STAMP.dump" | cut -f1)), videos-$STAMP.tgz ($(du -h "$DEST/videos-$STAMP.tgz" | cut -f1))"

# Off-server copy, if set up. Copies new files only (a mistake here can't wipe the copies), then
# clears copies older than $RKEEP days.
if [[ -n $REMOTE ]]; then
  rc() { docker run --rm -v /root/.config/rclone:/config/rclone -v "$DEST":/data:ro rclone/rclone:1.68 "$@"; }
  if rc copy /data "$REMOTE" --include 'db-*.dump' --include 'videos-*.tgz' && rc delete "$REMOTE" --min-age "${RKEEP}d"; then
    echo "$(date '+%F %T') copied off the server to $REMOTE"
  else
    echo "WARNING: the off-server copy to $REMOTE failed; the backup on this server is fine." >&2
    exit 2
  fi
fi
date '+%F %T' > "$DEST/last-success"
