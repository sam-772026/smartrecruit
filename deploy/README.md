# Running CareMatch on a VPS

One Ubuntu 24.04 VPS runs three containers: the app, Postgres and Caddy (HTTPS). Only ports 80 and 443 are open.
First use: the staff hiring interview. Staff sign in with their own accounts (`/login`); every key action is recorded
in the activity log under their name. Candidates only ever open their private `/apply/...` link.

## What you need

- A VPS with 2 vCPU, 4 GB RAM and 50 GB disk or more, Ubuntu 24.04, with your SSH key added.
- A subdomain (e.g. `careers.example.edu.au`) with an A record pointing at the VPS IP address.
- An Anthropic API key, kept only in `deploy/.env` on the server.

## If the server already runs Traefik (e.g. Hostinger Docker Manager)

Don't start Caddy, which would fight Traefik for ports 80 and 443. Set `TRAEFIK_ENTRYPOINT` and `TRAEFIK_CERTRESOLVER`
in `deploy/.env` (read the first two from Traefik's own settings, or run `deploy/init-env.sh`), and skip
`setup-server.sh`, which changes the firewall and SSH for the whole server. `deploy/compose.sh` then uses
`docker-compose.traefik.yml`: only the app and Postgres start, nothing is published on the host, and Traefik routes the
web address to the app with HTTPS. Use `deploy/compose.sh` wherever this guide says `$C`.

## First deploy

```bash
# 1. Harden the server (as root, after checking your SSH key login works)
git clone https://github.com/sam-772026/smartrecruit.git /opt/carematch
bash /opt/carematch/deploy/setup-server.sh

# 2. Settings (never commit this file)
cd /opt/carematch
bash deploy/init-env.sh        # asks a few questions and writes deploy/.env

# 3. Start, then create the tables
C="bash deploy/compose.sh"
$C up -d --build
$C exec app npx prisma db push --skip-generate
$C exec app npm run db:seed-courses    # course catalogue; safe to re-run, never deletes

# 4. Your own admin sign-in (prints a temporary password; you choose your own when you first sign in)
$C exec app npm run -s staff -- add you@example.com "Your Name" --admin

# 5. Daily backups and jobs
bash deploy/install-cron.sh
```

The live site refuses `npm run db:seed` and `db:reset` (they would delete every row). Sample data lives on the demo
site instead (see "Demo site" below).

Open `https://<your subdomain>/login`, sign in, choose RTO console, then Staff hiring. Add the rest of the hiring panel under
RTO console → Staff accounts; each gets a temporary password to pass on in person or by phone.

## Staff accounts

- Admins add people, reset passwords and switch accounts off under **Staff accounts**, and read the **Activity log**
  (invites, decisions, question edits, deletions, recordings and answers viewed, sign-ins), which downloads as CSV.
- Five wrong passwords in a row pause an account for 15 minutes. Sign-ins last 12 hours.
- Locked out, or the only admin left? From the server:

```bash
cd /opt/carematch
bash deploy/compose.sh exec app npm run -s staff -- list
bash deploy/compose.sh exec app npm run -s staff -- reset you@example.com     # new temporary password
bash deploy/compose.sh exec app npm run -s staff -- off someone@example.com   # or: on
```

## Daily jobs and backups

`bash deploy/install-cron.sh` (safe to re-run) sets up, in Sydney time:

- 02:30 `deploy/backup.sh`: database dump and recordings to `/var/backups/carematch`, each checked before it's kept,
  kept for `BACKUP_KEEP_DAYS` (default 14).
- 03:00 `deploy/cron.sh`: expiry reminders and candidate data deletion.
- 04:00 `deploy/restore.sh test latest`: restores the newest backup into a throwaway database to prove it works.

Logs are `/var/log/carematch-backup.log` and `/var/log/carematch-cron.log`.

```bash
bash deploy/backup.sh                    # back up now
bash deploy/restore.sh list              # what's there, and when the last complete backup finished
bash deploy/restore.sh test latest       # prove a backup restores (live site untouched)
bash deploy/restore.sh restore 20261202-0230   # put the live site back to that backup (asks first; backs up now first)
```

### Off-server copy (recommended)

A backup on the same server is lost with the server. Either turn on the provider's automatic VPS backups, or copy each
night's files to cloud storage with rclone. For Backblaze B2 (cheap, Sydney-friendly; any rclone provider works):

```bash
# One-off: make a bucket and an application key in Backblaze, then answer rclone's questions (name the remote "offsite")
docker run -it --rm -v /root/.config/rclone:/config/rclone rclone/rclone:1.68 config
# Then add to deploy/.env:
#   BACKUP_REMOTE=offsite:your-bucket-name
#   BACKUP_REMOTE_KEEP_DAYS=30
bash deploy/backup.sh                    # the last line should say "copied off the server"
```

Only new files are copied, so a mistake on the server can't wipe the off-server copies.

## Updating

```bash
cd /opt/carematch && git fetch origin main && git reset --hard origin/main
C="bash deploy/compose.sh"
$C up -d --build && $C exec app npx prisma db push --skip-generate && $C exec app npm run db:seed-courses
```

If the demo site is set up, update it too: `bash deploy/demo.sh update`.

`git reset --hard` makes the code match GitHub exactly (a local change to a tracked file, even a `chmod`, would
otherwise stop `git pull`). `deploy/.env` and the backups are not tracked, so they are never touched.
`prisma db push` refuses changes that would lose data; if it does, stop and check before going further.

## Demo site (sample data, for showing people)

A second, separate copy of the app with fictional sample people, on its own port. It has its own database, recordings,
settings (`deploy/demo.env`) and sign-ins, never sends email, uses the free stand-in scorer, and shows a "Demo site"
banner on every page. Only the demo is allowed to load sample data.

```bash
cd /opt/carematch
bash deploy/demo.sh setup                 # first time; port 8090 (or: bash deploy/demo.sh setup 8091)
bash deploy/demo.sh staff add you@example.com "Your Name" --admin   # your demo sign-in (temporary password)
bash deploy/demo.sh reset                 # fresh sample data any time (demo sign-ins are kept)
bash deploy/demo.sh update                # after updating the code
bash deploy/demo.sh domain demo.careers.example.com.au   # optional: HTTPS web address through Traefik
bash deploy/demo.sh remove                # delete it completely (asks first)
```

Open `http://<server IP>:8090`. Camera and microphone (video answers) only work on an `https://` address, so use
`demo.sh domain` with a DNS A record if you want to demonstrate recording. If the port doesn't open, check the VPS
firewall in the Hostinger panel allows it. The demo isn't backed up: `reset` rebuilds it.

## Clearing sample data from the live site

If sample data was loaded on the live site before real records arrived, this removes only the fictional sample people,
facilities, shifts, refresher sessions and job candidates. Real students (imported or added), staff accounts, real
candidates, the course catalogue and the activity log are kept. A sample person that an import added real records to is
left for you to check by hand.

```bash
cd /opt/carematch
bash deploy/backup.sh                                                  # a fresh backup first
bash deploy/compose.sh exec app npm run -s clear-sample               # shows what it would remove; changes nothing
bash deploy/compose.sh exec app npm run -s clear-sample -- --yes      # removes it, all in one go
```

## Email (needed for sign-up)

Students sign in with a code sent by email, and facilities get invite and password-reset links by email, so the live
site needs an SMTP mailbox before real students and facilities use it: set `SMTP_URL` and `MAIL_FROM` in `deploy/.env`
(see `env.example`), check `APP_URL` is the site's real address (links in emails use it), and run `$C up -d`. Without
email, the sign-up pages say codes can't be sent yet. The demo site shows codes on screen instead of emailing them.

Workers always get shift alerts in the app. To email them too, add an SMTP mailbox to `deploy/.env`
(see `env.example`: `SMTP_URL` and `MAIL_FROM`) and run `$C up -d`. Workers can turn emails off on their Alerts page.

## Security checklist

- SSH keys only, firewall on, automatic security updates (setup-server.sh).
- Postgres is not reachable from outside; its password is long and random.
- HTTPS with HSTS; candidate links are not leaked through the Referer header.
- Students and candidates sign in with a six-digit email code (10 minutes, 5 tries, 5 codes an hour per address); only
  hashes of codes, sign-in cookies and invite/reset links are stored. Facility team members use their own password
  (same rules as staff); invite links last 7 days and reset links 2 hours, and each works once.
- Staff pages need a personal sign-in (scrypt-hashed passwords, 12+ characters, pause after 5 wrong tries); every key
  action is in the activity log. Scheduled job URLs need a secret.
- `deploy/.env` is readable by root only and never committed. Backups in `/var/backups/carematch` are root-only.

## Moving to another server (e.g. from Hostinger Malaysia to an Australian provider)

Everything lives in two places: the database and the recordings volume. Moving takes about an hour, with a short pause.

```bash
# On the old server: stop new answers coming in, then back up
C="bash deploy/compose.sh"
$C stop app
bash deploy/backup.sh       # writes db-*.dump and videos-*.tgz to /var/backups/carematch
scp /var/backups/carematch/*-<latest stamp>.* deploy/.env  newserver:/root/

# On the new server: run setup-server.sh and clone the repo as in "First deploy", then
cp /root/.env deploy/.env
sed -i 's/^DATA_LOCATION=.*/DATA_LOCATION=Australia/' deploy/.env
$C up -d --build
$C exec -T db pg_restore -U carematch -d carematch --clean --if-exists < /root/db-<stamp>.dump
$C exec app npx prisma db push --skip-generate      # adds anything newer than the backup
$C restart app
$C exec -T app tar -C /data -xzf - < /root/videos-<stamp>.tgz
```

Then point the subdomain's DNS A record at the new server (HTTPS is issued automatically within a minute or two),
check a candidate page and the staff pages (staff accounts and the activity log move with the database), run
`bash deploy/install-cron.sh` on the new server, and only then delete the old server and its backups. Candidate links
keep working because they live in the database and the web address doesn't change.
