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
echo "Press Enter to skip for now: staff hiring interviews are then checked against the answer guide you write"
echo "(RTO console > Staff hiring > Questions and rubric), and worker interviews use a simple stand-in."
read -rsp "API key: " apikey; echo
if [[ -z $apikey ]]; then
  provider=stub
  echo "No key: using the answer guide (no AI). Add a key later by running deploy/init-env.sh again, then: deploy/compose.sh up -d"
else
  provider=anthropic
  [[ $apikey == sk-ant-* ]] || echo "Note: that doesn't look like an Anthropic key (they start with sk-ant-). You can fix it later in deploy/.env."
fi

umask 077
prev=$( [[ -f $OUT ]] && cat "$OUT" || true )
cat > "$OUT" <<EOF
SITE_DOMAIN=$domain
POSTGRES_PASSWORD=$dbpass
CRON_SECRET=$cronsecret
AI_PROVIDER=$provider
ANTHROPIC_API_KEY=$apikey
DATA_LOCATION=$location
TRAEFIK_ENTRYPOINT=$ep
TRAEFIK_CERTRESOLVER=$cr
EOF
# Keep any other settings added by hand (backups, maps), except the retired panel logins.
while IFS= read -r line; do
  key=${line%%=*}
  if [[ $line =~ ^[A-Z_]+= && $key != STAFF_USERS ]] && ! grep -q "^$key=" "$OUT"; then printf '%s\n' "$line" >> "$OUT"; fi
done <<< "$prev"
chmod 600 "$OUT"
echo "Saved deploy/.env (readable by root only)."
echo "Next, make your own staff sign-in (see deploy/README.md):"
echo "  bash deploy/compose.sh exec app npm run -s staff -- add you@example.com \"Your Name\" --admin"
