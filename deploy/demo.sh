#!/usr/bin/env bash
# The demo site: a separate copy of CareMatch with fictional sample data, for showing people.
# It has its own database, recordings and settings (deploy/demo.env), so it never sees or changes
# the live site, and the live site can't load sample data at all.
#
#   bash deploy/demo.sh setup [port]     first time: settings, start, load sample data (port 8090 unless given)
#   bash deploy/demo.sh staff add you@example.com "Your Name" --admin    a sign-in for the demo
#   bash deploy/demo.sh reset            wipe the demo and load fresh sample data (demo sign-ins are kept)
#   bash deploy/demo.sh update           after updating the code: rebuild and restart (keeps the demo's data)
#   bash deploy/demo.sh domain demo.careers.example.com.au    also serve it at that address with HTTPS (Traefik)
#   bash deploy/demo.sh status | stop | start | logs
#   bash deploy/demo.sh remove           delete the demo completely (asks first; the live site is untouched)
set -euo pipefail
cd "$(dirname "$0")/.."
ENV=deploy/demo.env
D() { docker compose -p carematch-demo -f deploy/docker-compose.demo.yml --env-file "$ENV" "$@"; }
get() { grep -m1 "^$1=" "$2" 2>/dev/null | cut -d= -f2- || true; }
put() { # put KEY VALUE: set a line in demo.env
  if grep -q "^$1=" "$ENV"; then sed -i "s|^$1=.*|$1=$2|" "$ENV"; else printf '%s=%s\n' "$1" "$2" >> "$ENV"; fi
}
need_env() { [[ -f $ENV ]] || { echo "The demo isn't set up yet. Run: bash deploy/demo.sh setup" >&2; exit 1; }; }
port_busy() { ss -ltnH "sport = :$1" 2>/dev/null | grep -q .; }

wait_ready() {
  for _ in $(seq 1 60); do
    D exec -T app curl -fsS -o /dev/null http://localhost:3000/login 2>/dev/null && return 0
    sleep 2
  done
  echo "The demo app didn't start. See: bash deploy/demo.sh logs" >&2; exit 1
}

load_sample() {
  echo "Loading fresh sample data into the demo..."
  D exec -T app sh -c 'rm -rf /data/videos/* 2>/dev/null; true'
  D exec -T app npm run -s db:seed
}

show_url() {
  echo
  echo "Demo site: $(get DEMO_URL "$ENV")"
  [[ -n $(get DEMO_DOMAIN "$ENV") ]] && echo "      also: http://$(get DEMO_IP "$ENV"):$(get DEMO_PORT "$ENV")"
  echo "Everything on it is fictional. Reset it any time with: bash deploy/demo.sh reset"
}

cmd=${1:-help}; shift || true
case $cmd in
  setup)
    if [[ ! -f $ENV ]]; then
      port=${1:-8090}
      if port_busy "$port"; then echo "Port $port is already used by something else on this server. Try another: bash deploy/demo.sh setup 8091" >&2; exit 1; fi
      ip=$(hostname -I | awk '{print $1}')
      umask 077
      cat > "$ENV" <<CONF
# Settings for the demo site only (deploy/demo.sh). Never put the live site's passwords or AI key here.
POSTGRES_PASSWORD=$(openssl rand -hex 24)
CRON_SECRET=$(openssl rand -hex 24)
DEMO_PORT=$port
DEMO_IP=$ip
DEMO_URL=http://$ip:$port
DEMO_DOMAIN=
DEMO_TRAEFIK=false
TRAEFIK_ENTRYPOINT=$(get TRAEFIK_ENTRYPOINT deploy/.env)
TRAEFIK_CERTRESOLVER=$(get TRAEFIK_CERTRESOLVER deploy/.env)
ORG_NAME=$(get ORG_NAME deploy/.env)
PRIVACY_EMAIL=$(get PRIVACY_EMAIL deploy/.env)
DATA_LOCATION=$(get DATA_LOCATION deploy/.env)
CONF
      chmod 600 "$ENV"
      echo "Saved the demo's own settings in $ENV."
    fi
    D up -d --build
    wait_ready
    D exec -T app npx prisma db push --skip-generate
    load_sample
    show_url
    echo
    echo "The demo has its own sign-ins. Make yours (prints a temporary password):"
    echo "  bash deploy/demo.sh staff add you@example.com \"Your Name\" --admin"
    ;;
  update)
    need_env
    D up -d --build
    wait_ready
    D exec -T app npx prisma db push --skip-generate
    show_url
    ;;
  reset)
    need_env
    D exec -T app npx prisma db push --skip-generate
    load_sample
    show_url
    ;;
  staff)
    need_env
    D exec -T app npm run -s staff -- "$@"
    ;;
  domain)
    need_env
    domain=${1:?give the web address, e.g. bash deploy/demo.sh domain demo.careers.example.com.au}
    [[ -n $(get TRAEFIK_ENTRYPOINT "$ENV") ]] || { echo "This needs Traefik on the server (TRAEFIK_ENTRYPOINT in deploy/.env)." >&2; exit 1; }
    put DEMO_DOMAIN "$domain"
    put DEMO_TRAEFIK true
    put DEMO_URL "https://$domain"
    D up -d
    echo "Point a DNS A record for $domain at this server ($(get DEMO_IP "$ENV")). HTTPS starts within a minute or two of that."
    show_url
    ;;
  status) need_env; D ps; show_url ;;
  stop) need_env; D stop ;;
  start) need_env; D up -d; show_url ;;
  logs) need_env; D logs --tail 100 app ;;
  remove)
    need_env
    read -rp "Delete the demo site and all its sample data? The live site is not affected. [y/N] " yn
    [[ $yn == [yY] ]] || { echo "Left it as it is."; exit 0; }
    D down -v --rmi local
    rm -f "$ENV"
    echo "The demo site has been removed."
    ;;
  *)
    sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
    ;;
esac
