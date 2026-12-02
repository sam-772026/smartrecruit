#!/usr/bin/env bash
# Sets up the daily jobs (safe to run again; it replaces its own earlier set-up), in Sydney time:
#   02:30 backup, 03:00 reminders and candidate-data deletion, 04:00 a restore test of the new backup.
# Converted to the server's own clock when installed (re-run after a daylight-saving change to stay exact).
# Logs: /var/log/carematch-*.log, rotated weekly.
set -euo pipefail
cd "$(dirname "$0")/.."
DIR=$(pwd)
[[ $(id -u) == 0 ]] || { echo "Run this as root." >&2; exit 1; }
command -v cron > /dev/null || command -v crond > /dev/null || { apt-get update -qq && apt-get install -y -qq cron; }

# Older guides put these lines in root's own crontab; remove them so nothing runs twice.
if crontab -l > /dev/null 2>&1; then
  crontab -l | grep -v "$DIR/deploy/" | crontab - || true
fi

# "HH:MM in Sydney" as "MM HH" on this server's clock.
at() { date -d "TZ=\"Australia/Sydney\" $1" '+%-M %-H'; }

cat > /etc/cron.d/carematch <<CRON
# CareMatch daily jobs, written by $DIR/deploy/install-cron.sh. Edit that script, not this file.
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
$(at 02:30) * * * root bash $DIR/deploy/backup.sh >> /var/log/carematch-backup.log 2>&1
$(at 03:00) * * * root bash $DIR/deploy/cron.sh >> /var/log/carematch-cron.log 2>&1
$(at 04:00) * * * root bash $DIR/deploy/restore.sh test latest >> /var/log/carematch-backup.log 2>&1
CRON
chmod 644 /etc/cron.d/carematch

cat > /etc/logrotate.d/carematch <<'ROT'
/var/log/carematch-*.log {
  weekly
  rotate 8
  compress
  missingok
  notifempty
}
ROT

systemctl enable --now cron > /dev/null 2>&1 || true
echo "Daily jobs set up: backup 02:30, reminders 03:00, restore test 04:00 Sydney time."
echo "On this server's clock (now $(date '+%H:%M %Z')):"
grep -v '^#\|^SHELL\|^PATH' /etc/cron.d/carematch
