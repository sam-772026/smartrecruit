# Running CareMatch on a VPS

One Ubuntu 24.04 VPS runs three containers: the app, Postgres and Caddy (HTTPS). Only ports 80 and 443 are open.
First use: the staff hiring interview. Everything except candidate links sits behind a password prompt for the
hiring panel until real staff accounts arrive in milestone 5.

## What you need

- A VPS with 2 vCPU, 4 GB RAM and 50 GB disk or more, Ubuntu 24.04, with your SSH key added.
- A subdomain (e.g. `careers.example.edu.au`) with an A record pointing at the VPS IP address.
- An Anthropic API key, kept only in `deploy/.env` on the server.

## First deploy

```bash
# 1. Harden the server (as root, after checking your SSH key login works)
git clone https://github.com/sam-772026/smartrecruit.git /opt/carematch
bash /opt/carematch/deploy/setup-server.sh

# 2. Settings and panel passwords (never commit these files)
cd /opt/carematch
cp deploy/env.example deploy/.env && chmod 600 deploy/.env    # fill in every value
cp deploy/staff_users.example deploy/staff_users              # one line per panel member
docker run --rm caddy:2 caddy hash-password --plaintext 'a-long-password'   # paste the hash in

# 3. Start, then create the tables
C="docker compose -f deploy/docker-compose.yml --env-file deploy/.env"
$C up -d --build
$C run --rm app npx prisma db push
```

**Never run `npm run db:seed` or `db:reset` on the server: they delete every row.**

Open `https://<your subdomain>`, log in at the password prompt, choose RTO console, then Staff hiring.

## Daily jobs and backups

```bash
crontab -e
# 02:30 backups, 03:00 reminders and candidate-data deletion (server time)
30 2 * * * /opt/carematch/deploy/backup.sh >> /var/log/carematch-backup.log 2>&1
0 3 * * * /opt/carematch/deploy/cron.sh >> /var/log/carematch-cron.log 2>&1
```

Backups stay on the server for 14 days. Also keep a copy elsewhere: turn on the provider's weekly snapshots,
and copy `/var/backups/carematch` off the server. Restore a database dump with
`$C exec -T db pg_restore -U carematch -d carematch --clean < db-YYYYMMDD-HHMM.dump`.

## Updating

```bash
cd /opt/carematch && git pull
$C up -d --build && $C run --rm app npx prisma db push
```

`prisma db push` refuses changes that would lose data; if it does, stop and check before going further.

## Security checklist

- SSH keys only, firewall on, automatic security updates (setup-server.sh).
- Postgres is not reachable from outside; its password is long and random.
- HTTPS with HSTS; candidate links are not leaked through the Referer header.
- Staff pages need a panel password; scheduled job URLs are blocked publicly.
- `deploy/.env` and `deploy/staff_users` are readable by root only and never committed.
