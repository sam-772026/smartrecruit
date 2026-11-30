#!/usr/bin/env bash
# Nightly backup: database dump + recordings, kept for 14 days in /var/backups/carematch.
# Copy these off the server too (Hostinger snapshots, or rclone to cloud storage).
set -euo pipefail
cd "$(dirname "$0")/.."
DEST=/var/backups/carematch
STAMP=$(date +%Y%m%d-%H%M)
mkdir -p "$DEST" && chmod 700 "$DEST"
C="docker compose -f deploy/docker-compose.yml --env-file deploy/.env"
$C exec -T db pg_dump -U carematch -Fc carematch > "$DEST/db-$STAMP.dump"
$C exec -T app tar -C /data -czf - videos > "$DEST/videos-$STAMP.tgz"
find "$DEST" -type f -mtime +14 -delete
echo "Backup written: $DEST/*-$STAMP.*"
