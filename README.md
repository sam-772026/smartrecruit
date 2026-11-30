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
2. AI interview and video intro (transcript-only scoring)
3. Badges admin, placement reference, expiry alerts with renewal booking, ops review queue, outcomes report
4. Student management system import; NDIS, AHPRA and VEVO checks
5. Deploy to AWS Sydney, real sign-in, security hardening
