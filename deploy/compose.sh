#!/usr/bin/env bash
# Runs docker compose with the right file: the Traefik variant when deploy/.env sets TRAEFIK_ENTRYPOINT
# (a server that already has Traefik), otherwise the standalone Caddy setup.
set -euo pipefail
cd "$(dirname "$0")/.."
F=deploy/docker-compose.yml
grep -q '^TRAEFIK_ENTRYPOINT=.' deploy/.env && F=deploy/docker-compose.traefik.yml
exec docker compose -f "$F" --env-file deploy/.env "$@"
