# Running CareMatch on a VPS

One Ubuntu 24.04 VPS runs three containers: the app, Postgres and Caddy (HTTPS). Only ports 80 and 443 are open.
First use: the staff hiring interview. Everything except candidate links sits behind a password prompt for the
hiring panel until real staff accounts arrive in milestone 5.

## What you need

- A VPS with 2 vCPU, 4 GB RAM and 50 GB disk or more, Ubuntu 24.04, with your SSH key added.
- A subdomain (e.g. `careers.example.edu.au`) with an A record pointing at the VPS IP address.
- An Anthropic API key, kept only in `deploy/.env` on the server.

## If the server already runs Traefik (e.g. Hostinger Docker Manager)

Don't start Caddy, which would fight Traefik for ports 80 and 443. Set `TRAEFIK_ENTRYPOINT`, `TRAEFIK_CERTRESOLVER`
and `STAFF_USERS` in `deploy/.env` (read the first two from Traefik's own settings, or run `deploy/init-env.sh`), and skip
`setup-server.sh`, which changes the firewall and SSH for the whole server. `deploy/compose.sh` then uses
`docker-compose.traefik.yml`: only the app and Postgres start, nothing is published on the host, and Traefik routes the
web address to the app with HTTPS. Use `deploy/compose.sh` wherever this guide says `$C`.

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
C=deploy/compose.sh
$C up -d --build
$C exec app npx prisma db push --skip-generate
$C exec app npm run db:seed-courses    # course catalogue; safe to re-run, never deletes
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
$C up -d --build && $C exec app npx prisma db push --skip-generate && $C exec app npm run db:seed-courses
```

`prisma db push` refuses changes that would lose data; if it does, stop and check before going further.

## Shift alert emails (optional)

Workers always get shift alerts in the app. To email them too, add an SMTP mailbox to `deploy/.env`
(see `env.example`: `SMTP_URL` and `MAIL_FROM`) and run `$C up -d`. Workers can turn emails off on their Alerts page.

## Security checklist

- SSH keys only, firewall on, automatic security updates (setup-server.sh).
- Postgres is not reachable from outside; its password is long and random.
- HTTPS with HSTS; candidate links are not leaked through the Referer header.
- Staff pages need a panel password; scheduled job URLs are blocked publicly.
- `deploy/.env` and `deploy/staff_users` are readable by root only and never committed.

## Moving to another server (e.g. from Hostinger Malaysia to an Australian provider)

Everything lives in two places: the database and the recordings volume. Moving takes about an hour, with a short pause.

```bash
# On the old server: stop new answers coming in, then back up
C=deploy/compose.sh
$C stop app
deploy/backup.sh            # writes db-*.dump and videos-*.tgz to /var/backups/carematch
scp /var/backups/carematch/*-<latest stamp>.* deploy/.env deploy/staff_users  newserver:/root/

# On the new server: run setup-server.sh and clone the repo as in "First deploy", then
cp /root/.env deploy/.env && cp /root/staff_users deploy/staff_users
sed -i 's/^DATA_LOCATION=.*/DATA_LOCATION=Australia/' deploy/.env
$C up -d --build
$C exec -T db pg_restore -U carematch -d carematch --clean --if-exists < /root/db-<stamp>.dump
$C exec app npx prisma db push --skip-generate      # adds anything newer than the backup
$C restart app
$C exec -T app tar -C /data -xzf - < /root/videos-<stamp>.tgz
```

Then point the subdomain's DNS A record at the new server (HTTPS is issued automatically within a minute or two),
check a candidate page and the staff pages, and only then delete the old server and its backups. Candidate links
keep working because they live in the database and the web address doesn't change.
