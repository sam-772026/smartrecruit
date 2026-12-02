# CareMatch design system

Direction A, "Refined minimalism": quiet, exact and fast. White space and hairlines carry the structure;
colour is used only for status and the one primary action on a screen.

Everything below lives in code. New screens get the look (and dark mode) by using the tokens and
components; never style with raw Tailwind palette colours such as `zinc-500` or `emerald-50`.

## Tokens (`src/app/globals.css`)

| Token (Tailwind utility) | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | #ffffff | #0b0b0d | Page background |
| `surface` | #f6f6f7 | #141417 | Quiet panels, hover, table heads |
| `raised` | #ffffff | #18181b | Cards, inputs, sheets |
| `line` / `line-strong` | #e7e7ea / #d1d1d6 | #26262b / #3a3a41 | Hairlines / input borders |
| `ink` / `muted` / `faint` | #111114 / #5c5c66 / #6e6e78 | #ececef / #a3a3ad / #8c8c96 | Text: primary / secondary / hints (all at least 4.5:1) |
| `accent` (+ `-hover`, `-soft`, `-ink`), `on-accent` | Eucalyptus #0b7a63 | #3cc1a0 | Primary action, selection, brand mark |
| `ok`, `warn`, `bad`, `info` (+ `-soft`) | green, amber, red, blue | lighter for dark | Status only |

Dark mode follows the device setting (`prefers-color-scheme`). Radii: controls 8px (`rounded-control`),
cards 10px (`rounded-card`), sheets 16px (`rounded-sheet`). Elevation: cards are flat with a hairline;
only floating things (sheets, the command palette, a highlighted offer) get `shadow-pop`.

## Type

Inter (system font on Apple devices as fallback), body 15px. Scale: 12 / 13 / 15 / 17 / 22 / 28.
Page titles 22 to 24px semibold; the worker app uses iOS-style 28px bold large titles. Section labels are
13px semibold `muted`, in sentence case (no uppercase eyebrows). Numbers in tables use `tabular`.

## Icons (`src/components/icons.tsx`)

One inline SVG set: 24px grid, 1.75px stroke, round caps, no dependency. `<Icon name="calendar" />`.
Icons are decorative (`aria-hidden`); the control around them carries the accessible name. No emoji.

## Components (`src/components/ui.tsx`)

| Component | When |
| --- | --- |
| `Button` | Any form submit. Shows a spinner and blocks double submits while the server action runs. Variants `primary` (one per view), `secondary`, `ghost`, `danger`; sizes `sm` 32px, `md` 40px, `lg` 48px (phone primary actions) |
| `ConfirmSubmit` | A submit that books or sends something (accept a shift, offer a shift). Opens a bottom sheet on phones, a dialog on desktop |
| `LinkButton`, `buttonClass()` | Links that look like buttons |
| `Card` | One level of grouping. Use `p-0` with `divide-y divide-line` for lists. Don't nest cards |
| `Pill` | Status as a dot and a word (`green` `amber` `red` `blue`); `grey` is a neutral tag |
| `Notice` | Feedback after an action; announced to screen readers |
| `PageHeader`, `SectionTitle` | Page title with actions; quiet section label |
| `Stat` | A figure, optionally against a target marker |
| `Progress`, `Avatar`, `EmptyState` | As named |
| `fieldClass`, `textareaClass`, `labelClass` | Form controls; 16px text on phones so iOS doesn't zoom |

## Shells

- `StaffShell` (facility, RTO, ops): left sidebar with sections, ⌘K page jumper (pages only, never people),
  Switch user at the bottom. Below 1024px it becomes a top bar with a scrolling nav.
- Worker app: large-title header, bottom tab bar (Today, Shifts, Wallet, Me) with safe-area padding.
  `WorkerSubpage` is a pushed screen with a back button.

## Interaction and motion

- Every async action gives immediate feedback (pending button) and a result (`Notice`).
- Booking and offering ask for confirmation first; nothing that commits someone happens on one tap.
- Motion is short (150 to 220ms) and only for state changes: sheets rise, notices fade in, chevrons turn.
  `prefers-reduced-motion` turns it all off.
- Focus is always visible (2px blue ring). Touch targets are at least 40px, 48px for phone primary actions.

## Layout

Staff pages: content max 1152px, 24 to 40px gutters, one focal block at the top ("Needs attention",
"Shifts need a worker", the shortlist). Worker app: one column, max 448px, 16px gutters, the single next
step at the top of Today.

## Maps (worker "Near me")

`src/components/JobsMap.tsx`: Leaflet with OpenStreetMap tiles (free, no key), greyed so only our pins carry colour
(dark mode inverts the tiles). Facility pins are accent circles with the number of open shifts; a grey pin means the
worker can't take those shifts yet. The worker's point is the `info` blue dot. The list under the map is the
accessible version and is always present. A worker's live location is used in the browser only and never saved.
