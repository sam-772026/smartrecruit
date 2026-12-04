# CareMatch (pilot MVP)

Healthcare staffing platform for an Australian RTO: workers trained by the RTO are verified once and matched to shifts at partner aged care, NDIS and community health providers. Phase 1 is matching only; the facility employs and pays the worker.

One Next.js app serves three surfaces on one backend:

| Path | Who | What |
|---|---|---|
| `/worker` | Students and graduates (mobile web, add to home screen) | Ready to work checklist, credential wallet, expiry alerts, student visa hours, shift offers and feed |
| `/facility` | Facility roster managers | Post a shift, compliant shortlist with reasons, offer, favourites, compliance view of booked worker |
| `/rto` | RTO admin | Cohort pipeline, readiness per student, pilot metrics, partner facilities |

## Compliance rules (`src/lib/compliance.ts`)

Hard filters, re-run at the moment of booking. A non-compliant booking is impossible, not just warned about.

- First aid, CPR, Code of Conduct for every shift
- NDIS shifts: NDIS Worker Screening Check
- Aged care: police check or NDIS screening
- Community: police check
- Shifts involving children: WWCC
- EN/RN: AHPRA
- Visa holders: verified work rights; student visas capped at 48 hours in any Monday-start fortnight (Sydney time), uncapped in scheduled course breaks
- A credential must still be valid when the shift ends
- No overlapping bookings

Matching (`src/lib/matching.ts`) ranks eligible workers on trainer-verified skills and units, familiarity, travel, language (positive match only, never a filter) and a new-graduate share. No protected attributes are inputs.

These rules come from the product spec and still need legal sign-off.

## AI screening (`src/lib/ai/`)

- **Interview:** five written scenarios per role (personal care or disability support), the same for every worker. Claude scores each answer from 1 to 4 on safety (weighted double), person-centred care and procedure, and writes a short summary and evidence-based tags. The result is a band (Strong, Ready, Needs a conversation), never a pass or fail. Any unsafe answer, any borderline score, and a 10% random sample go to a person for review.
- **Video intro:** 60 to 120 seconds, with a practice run and unlimited re-records, explicit consent, and deletion at any time. **Only the transcript is scored**, so no model ever receives the video. The worker checks and corrects the transcript before it's scored. Facilities watch the clip themselves, alongside the summary.
- **Who can watch a video:** the worker, the RTO, and a facility that has booked the worker or has an open shift the worker is eligible for.
- **Providers:** `AI_PROVIDER=bedrock` (Claude on AWS Bedrock, Sydney, for production), `anthropic` (for development), or the stand-in scorer by default. The first-party API turns on server-side refusal fallbacks. Any refusal or outage sends the item to human review rather than blocking the worker.
- **Transcription** uses stand-in captions until Amazon Transcribe (Sydney) is connected in milestone 5.

## Run locally

Needs Node 22 and PostgreSQL.

```bash
npm install
cp .env.example .env   # set DATABASE_URL
npm run db:reset       # create tables and load fictional demo data
npm run dev            # http://localhost:3000
npm test               # compliance and matching tests
```

Sign-in: students and graduates sign in at `/join` with their email and a one-time code (no password); a new student is
matched to their imported record by student ID and date of birth, and anyone who doesn't match waits under RTO console ›
Sign-ups. Facilities register at `/facility/register` (staff approve them before they can post shifts) or are added by
staff, and each team member signs in at `/facility/login` with their own password, set and reset from emailed links. Job
candidates can apply through a role's sign-up link (`/jobs/<code>`) with name, email, mobile and an email code. RTO staff
sign in at `/login`, and can open any view ("Switch view") to check what people see. Codes go by email (`SMTP_URL`);
SMS can be added as a second channel in `src/lib/codes.ts`.

## Milestones

1. Vertical slice (this) ✔
2. AI interview and video intro (transcript-only scoring) ✔
3. Badges admin, placement reference, expiry alerts with renewal booking, language and culture matching ✔
4. Credential checks and ops review queue, student management system import, outcomes report ✔
5. Deploy to AWS Sydney, real sign-in, security hardening

## Clickable demo

`demo/` is an in-browser version of the app for showing people without a server. It runs the same compliance,
matching and stand-in scoring code from `src/lib`, with the database replaced by a snapshot of the seed data
(dates move forward so it always looks current) and changes kept in the viewer's browser.

```bash
npm run db:reset && npm run demo:data   # refresh demo/data.json from the seed
npm run demo:build                      # writes demo/dist/carematch-demo.html (one self-contained page)
```

## Milestone 3: badges, references, alerts, language and culture

- **Trainer badges** (`/rto/badges`): a trainer signs off a practical skill with how they assessed it. Badges count fully in
  matching (a completed unit alone counts 0.7). Withdrawn badges stop counting straight away.
- **Placement references**: students ask from the app (`/worker/reference`) or RTO staff request one (`/rto/references`).
  Only RTO staff can issue the supervisor's one-time link, so a student can never fill in their own. Links expire after
  21 days, work once, and only a hash is stored. Supervisors answer at `/reference/<token>` without logging in. A
  "would hire again" reference adds a reason on shortlists, and counts as familiarity at the same site.
- **Expiry alerts and refreshers**: reminders at 60, 30 and 7 days and on the day of expiry, each sent once, paused while a
  refresher is booked (`src/lib/alerts.ts`). In-app now; SMS in milestone 5. Schedule a daily
  `POST /api/cron/expiry-alerts` with `Authorization: Bearer $CRON_SECRET`. Students book CPR and first aid refreshers in the
  app; marking them attended in `/rto/refreshers` renews the credential in their wallet.
- **Language and culture**: facilities list residents' languages and cultural or faith practices (`/facility/profile`);
  workers optionally list languages and practices they know (`/worker/profile`). Up to 10 points, positive only, never a
  filter. Cultural items are framed as knowledge, not the worker's own background.

## Milestone 4: checks, ops review queue, student import, outcomes

- **Credential checks** (`src/lib/integrations/checks.ts`): format rules for NDIS screening, AHPRA, WWCC, VEVO, police check,
  first aid and CPR, with the official register and steps for each. Workers add their own at `/worker/checks?type=…`; the
  check stays pending until ops confirms it. Every check goes through a `Verifier`; all are manual for now, so an API
  (for example a VEVO or police check provider) can replace one without changing the screens.
- **Ops review queue** (`/ops`, sign in as "CareMatch ops"): checks (24 h target), flagged interviews and videos that the AI
  couldn't assess (48 h). Tasks open automatically (`src/lib/review.ts`), are claimed by one reviewer at a time, and show
  on time, due soon or overdue. Verifying needs a tick confirming the reviewer checked the official source; rejecting or
  asking for more sends the worker a message. Video "record again" deletes the clip.
- **Student import** (`/rto/import`): CSV from any student management system, as a student list or a results list
  (AVETMISS outcome 20, 51 or 60 counts as complete). Preview first; applying only adds units, raises placement hours,
  records first aid and CPR issued by the RTO, and creates new students. It never deletes. Each change is audited.
- **Check records import** (`/rto/import?source=checks`, `src/lib/integrations/checks-import.ts`): one row per check from the
  RTO's in-house records system. First aid, CPR, vaccinations and code of conduct arrive verified as RTO records; NDIS
  screening, police checks, WWCC, AHPRA and visas arrive pending and open an ops task to confirm on the official register.
  Manual handling adds unit HLTWHS005. Expired checks, checks already held and unknown students are skipped.
- **Outcomes** (`/rto/outcomes`, CSV at `/api/rto/outcomes.csv`): fill rate and graduates working within 30 days against the
  pilot targets (70% and 50%), time to fill, days to first shift, repeat bookings, renewals and rehire rate, by cohort and
  per student. The CSV is safe to open in Excel (no formula injection).

## Video answers to interview questions

Workers can type each interview answer or record themselves saying it (`/worker/interview?mode=video`). A spoken answer is
stored as an `AnswerClip`; the worker checks and corrects its transcript, and only that transcript is scored, never the
video. Clips are visible to the worker, RTO staff and ops reviewers (`/api/interview/clip/<id>`), never facilities. After
scoring, the worker can delete their recordings; the transcripts stay as their answers. Captions are stand-ins until
Amazon Transcribe is connected in milestone 5.

## Staff hiring: custom role interviews (`src/lib/hiring/`, `/rto/hiring`, `/apply/[token]`)

For the RTO's own job openings, such as an office administrator. Not part of the worker flow.

- RTO staff create a role from the office administrator template, then edit the questions, the "strong answer covers"
  points and a weighted rubric (essential, important, nice to have). Questions and rubric lock once a candidate starts,
  so every candidate is scored the same way; "Make a copy" starts a new version.
- Staff invite a shortlisted candidate by name and email and get a private link (only its hash is stored). No account needed.
- The candidate reads a collection notice (AI use, words only, a person decides, stored in Australia, retention period,
  contact for adjustments), agrees, then answers by typing or video. Video answers are transcribed and the candidate
  checks the text; only that text is scored. Until Amazon Transcribe is switched on, the candidate types a short version.
  Candidates can change answers before submitting, or withdraw and delete everything.
- **Answer guide (no AI):** each question has "a strong answer covers" points, an optional model answer, and the criteria it
  gives evidence for, all edited in Questions and rubric (the model answer and links stay editable after candidates start;
  "Score everyone again" re-runs scoring). With no `ANTHROPIC_API_KEY` (or `AI_PROVIDER=stub`), `src/lib/hiring/guide-scorer.ts`
  scores each answer by key-word coverage of the points and overlap with the model answer, and each criterion from its linked
  questions. With a key, the AI is used and the model answer is given to it as an example of the standard expected.
- Scoring uses the same `AI_PROVIDER` switch (`src/lib/hiring/scorer.ts`). The model gets only the answer text, never the
  video, name or email. Output: a score per question and per criterion with evidence, a summary, strengths, gaps,
  follow-up questions for the face-to-face, and a red flag (e.g. sharing private information). If the AI can't score,
  staff read the answers themselves ("Try AI scoring again").
- Results are ranked by weighted score. Bands (Strong match, Worth a look, Weaker match, Check answers first) are a sorting
  aid; staff record the decision. Clip views and candidate views are audit-logged.
- Retention: answers and recordings are deleted `retainDays` (default 180) after submitting. Schedule
  `POST /api/cron/purge-candidates` daily with `Authorization: Bearer $CRON_SECRET`.

## Upskill nudges: free and paid courses

Workers see suggested courses on a Training card on the home screen and at `/worker/courses`. Suggestions come from credentials that are expiring or lapsed, then from skills that open shifts ask for and the worker doesn't have yet (`src/lib/upskill.ts`).

Training is free for active workers. "Active" means completed shifts in a rolling window:

| Tier | Default | What's free |
| --- | --- | --- |
| Active | 1+ shifts in 30 days | Core refreshers (CPR, first aid, manual handling, infection control) |
| Regular | 4+ shifts | Refreshers and every CPD module |
| Core team | 10+ shifts | As above, plus a discount (default 20%) on accredited units |

The window, thresholds and discount are set by RTO staff at `/rto/courses`, with each change audited. Free places are taken straight away. Paid places are requests: nothing is charged in the app, and the campus confirms the place after taking payment its usual way. Check any accredited-unit discount against the RTO's fee and marketing policies, because the Standards for RTOs restrict inducements to enrol in accredited training.

## Shift alerts and urgent fill (`src/lib/shift-alerts.ts`)

- **Shift alerts:** when a facility posts a shift, every worker who meets every check for it and lives within their
  chosen distance (5 to 40 km, default 15) gets an alert in the app, and by email when SMTP is set up. Up to 5 a day
  per worker. The alert opens the Shifts tab with that shift on top, ready to accept. Workers set the distance, or
  turn alerts off, on `/worker/alerts`. Alerts for shifts that have since been filled show as "Filled".
- **Urgent fill:** a facility ticks "Urgent" when posting, or presses "Send urgent alert" on an open shift. Every cleared
  worker within the chosen range (5 to 25 km, never further than the worker's own setting) is alerted, ignoring the
  daily limit. The first to accept is booked: the booking only goes through if the shift is still open at that
  instant, so two people can never both get it. The facility can widen the range; nobody is alerted twice.
- The worker app refreshes itself every 30 seconds, and a facility's shift page every 15 seconds while an urgent alert is out, so new alerts and fills show up without a reload.
- Email is optional (`SMTP_URL`, `MAIL_FROM`). Web push and SMS are the next steps.

## Guide and What's new (`/rto/guide`, `src/content/guide.ts`)

A plain-language manual for RTO staff: every module and feature (what it is, who uses it, where to find it, and whether
it is live, live with a stand-in, or coming next), plus a dated "What's new" list. Everything comes from one data file,
`src/content/guide.ts`.

**Every pull request that adds, changes or removes something people can see or use must update that file:** add a
`WHATS_NEW` entry at the top (Sydney date) and add or edit the feature under its module. `src/content/guide.test.ts`
checks the dates are newest first, module ids match, and every link opens a real RTO page.
