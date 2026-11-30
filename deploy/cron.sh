#!/usr/bin/env bash
# Daily jobs: expiry reminders and the candidate data retention sweep. Calls the app from inside
# its container, so the cron endpoints never need to be public.
set -euo pipefail
cd "$(dirname "$0")/.."
C="docker compose -f deploy/docker-compose.yml --env-file deploy/.env"
for job in expiry-alerts purge-candidates; do
  $C exec -T app sh -c "curl -fsS -X POST -H \"Authorization: Bearer \$CRON_SECRET\" http://localhost:3000/api/cron/$job"
  echo
done
