#!/usr/bin/env bash
# Writes deploy/.env on the server by asking a few questions. Secrets are generated here or typed
# in hidden, and never leave the server. Re-running asks before overwriting.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=deploy/.env

old() { [[ -f $OUT ]] && grep -m1 "^$1=" "$OUT" | cut -d= -f2- || true; }
if [[ -f $OUT ]]; then
  read -rp "deploy/.env already exists. Replace it? (the database password is kept) [y/N] " yn
  [[ $yn == [yY] ]] || { echo "Left it as it is."; exit 0; }
fi
# The database was created with this password, so it must survive a re-run.
dbpass=$(old POSTGRES_PASSWORD); dbpass=${dbpass:-$(openssl rand -hex 24)}
cronsecret=$(old CRON_SECRET); cronsecret=${cronsecret:-$(openssl rand -hex 24)}

read -rp "Web address (e.g. careers.example.com.au): " domain
read -rp "Country where this server is (shown to candidates, e.g. Malaysia): " location
read -rp "Does this server already run Traefik? [Y/n] " tr
if [[ $tr != [nN] ]]; then
  read -rp "Traefik HTTPS entrypoint [websecure]: " ep; ep=${ep:-websecure}
  read -rp "Traefik certificate resolver [letsencrypt]: " cr; cr=${cr:-letsencrypt}
else
  ep=""; cr=""
fi

echo
echo "Anthropic API key (from console.anthropic.com). It won't show as you type or paste."
echo "Press Enter to skip for now: interviews are then scored by a simple stand-in, good for testing only."
read -rsp "API key: " apikey; echo
if [[ -z $apikey ]]; then
  provider=stub
  echo "No key: using the stand-in scorer. Add a key later by running deploy/init-env.sh again, then: deploy/compose.sh up -d"
else
  provider=anthropic
  [[ $apikey == sk-ant-* ]] || echo "Note: that doesn't look like an Anthropic key (they start with sk-ant-). You can fix it later in deploy/.env."
fi

echo
echo "Hiring panel logins for the staff pages. Enter an empty username when done."
users=""
while true; do
  read -rp "Username (e.g. a first name): " u
  [[ -z $u ]] && break
  [[ $u =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Letters, numbers, dots, dashes only."; continue; }
  read -rsp "Password for $u (12+ characters): " p1; echo
  read -rsp "Repeat it: " p2; echo
  [[ $p1 == "$p2" ]] || { echo "Didn't match, try again."; continue; }
  (( ${#p1} >= 12 )) || { echo "Too short, try again."; continue; }
  line=$(printf '%s\n' "$p1" | docker run -i --rm httpd:2.4-alpine htpasswd -niB -C 12 "$u" | tr -d '\r\n')
  users=${users:+$users,}$line
done
[[ -n $users ]] || { echo "At least one panel login is needed."; exit 1; }

umask 077
cat > "$OUT" <<EOF
SITE_DOMAIN=$domain
POSTGRES_PASSWORD=$dbpass
CRON_SECRET=$cronsecret
AI_PROVIDER=$provider
ANTHROPIC_API_KEY=$apikey
DATA_LOCATION=$location
TRAEFIK_ENTRYPOINT=$ep
TRAEFIK_CERTRESOLVER=$cr
STAFF_USERS='$users'
EOF
chmod 600 "$OUT"
echo "Saved deploy/.env (readable by root only)."
if [[ -z $ep ]]; then
  # The Caddy setup reads panel logins from deploy/staff_users, one "user hash" per line.
  printf '%s\n' "$users" | tr ',' '\n' | sed 's/:/ /' > deploy/staff_users
  chmod 600 deploy/staff_users
fi
