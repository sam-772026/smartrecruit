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

Sign-in is a demo persona picker for now. It is replaced by one-time codes (workers) and work accounts (staff) before real users.

## Milestones

1. Vertical slice (this) ✔
2. AI interview and video intro (transcript-only scoring) ✔
3. Badges admin, placement reference, expiry alerts with renewal booking, ops review queue, outcomes report
4. Student management system import; NDIS, AHPRA and VEVO checks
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
