# CareMatch: notes for contributors and AI assistants

- Read `README.md` for what the app does and `DESIGN.md` before touching any screen (direction A, refined minimalism;
  use the tokens and `src/components/ui.tsx`, never raw Tailwind palette colours).
- **Keep the RTO guide current.** Any change that adds, changes or removes something a person can see or use must, in the
  same pull request, update `src/content/guide.ts`:
  1. add an entry at the top of `WHATS_NEW` (newest first, date in Sydney time, one or two plain sentences), and
  2. add or edit the feature under the right module in `MODULES` (status `live`, `standin` with a `note`, or `planned`).
  Write for a non-technical RTO manager: no code names, file paths or jargon. Only link (`href`) to `/rto` pages.
  `npm test` runs `src/content/guide.test.ts`, which checks this file.
- Put the exact deploy commands in every pull request body:
  `cd /opt/carematch && git pull && deploy/compose.sh up -d --build` (plus any database or env steps the change needs).
