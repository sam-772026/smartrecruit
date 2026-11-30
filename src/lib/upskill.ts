/**
 * Upskill nudges: which courses to suggest to a worker, and what each one costs them.
 *
 * "Active" means completed shifts in a rolling window (30 days by default). The more a worker
 * works, the more training is free:
 *   tier 1 (1+ shifts):  core refreshers free (CPR, first aid, manual handling, infection control)
 *   tier 2 (4+ shifts):  the whole CPD library free
 *   tier 3 (10+ shifts): a discount on accredited units
 * All thresholds live in UpskillSettings and are edited in the RTO console.
 *
 * Compliance caution: ASQA's Standards for RTOs restrict offering inducements to enrol in accredited
 * training. Free non-accredited CPD tied to work is low risk; a discount on accredited units should
 * be checked against the RTO's marketing and fee policies before it goes live.
 */
import type { CredentialType } from "./compliance";

export interface Settings {
  windowDays: number;
  tier1Shifts: number;
  tier2Shifts: number;
  tier3Shifts: number;
  tier3DiscountPct: number;
}

export const DEFAULT_SETTINGS: Settings = { windowDays: 30, tier1Shifts: 1, tier2Shifts: 4, tier3Shifts: 10, tier3DiscountPct: 20 };

export type CourseKind = "REFRESHER" | "CPD" | "ACCREDITED";

export interface CourseLike {
  id: string;
  title: string;
  kind: CourseKind;
  unitCode: string | null;
  credentialType: CredentialType | string | null;
  skill: string | null;
  priceCents: number;
  durationLabel: string;
  description: string;
}

export const TIER_NAMES = ["Not active yet", "Active", "Regular", "Core team"] as const;

export function tierPerks(s: Settings): string[] {
  return [
    "Complete a shift to unlock free training.",
    "Core refreshers free",
    "Core refreshers and all CPD modules free",
    `Free refreshers and CPD, plus ${s.tier3DiscountPct}% off accredited units`,
  ];
}

export function settingsErrors(s: Settings): string[] {
  const e: string[] = [];
  const whole = (n: number) => Number.isInteger(n);
  if (![s.windowDays, s.tier1Shifts, s.tier2Shifts, s.tier3Shifts, s.tier3DiscountPct].every(whole)) e.push("Use whole numbers.");
  if (s.windowDays < 7 || s.windowDays > 365) e.push("The window must be between 7 and 365 days.");
  if (s.tier1Shifts < 1) e.push("Active needs at least 1 shift.");
  if (!(s.tier2Shifts > s.tier1Shifts)) e.push("Regular must need more shifts than Active.");
  if (!(s.tier3Shifts > s.tier2Shifts)) e.push("Core team must need more shifts than Regular.");
  if (s.tier3DiscountPct < 0 || s.tier3DiscountPct > 100) e.push("The discount must be between 0 and 100%.");
  return e;
}

/** Completed shifts: end time inside the window and already passed. */
export function shiftsInWindow(endedShiftEnds: Date[], now: Date, windowDays: number): number {
  const from = now.getTime() - windowDays * 86_400_000;
  return endedShiftEnds.filter((d) => d.getTime() <= now.getTime() && d.getTime() > from).length;
}

export function tierFor(shifts: number, s: Settings): 0 | 1 | 2 | 3 {
  if (shifts >= s.tier3Shifts) return 3;
  if (shifts >= s.tier2Shifts) return 2;
  if (shifts >= s.tier1Shifts) return 1;
  return 0;
}

export function nextTier(shifts: number, s: Settings): { tier: 1 | 2 | 3; needed: number } | null {
  const t = tierFor(shifts, s);
  if (t === 3) return null;
  const target = [s.tier1Shifts, s.tier2Shifts, s.tier3Shifts][t];
  return { tier: (t + 1) as 1 | 2 | 3, needed: target - shifts };
}

/** Lower-cases the first letter only, so "CPD" stays as it is mid-sentence. */
export function lcFirst(t: string): string {
  return /^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);
}

export function dollars(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

export interface Price {
  cents: number;
  full: number;
  /** "Free", "$29" or "$312 (20% off)". */
  label: string;
  /** How to get a better price, if there is one. */
  unlock: string | null;
}

const plural = (n: number) => `${n} more shift${n === 1 ? "" : "s"}`;

export function priceFor(course: Pick<CourseLike, "kind" | "priceCents">, tier: number, shifts: number, s: Settings): Price {
  const full = course.priceCents;
  const freeAt = course.kind === "REFRESHER" ? 1 : course.kind === "CPD" ? 2 : null;
  if (freeAt !== null) {
    if (tier >= freeAt) return { cents: 0, full, label: "Free", unlock: null };
    const need = (freeAt === 1 ? s.tier1Shifts : s.tier2Shifts) - shifts;
    return { cents: full, full, label: dollars(full), unlock: `Work ${plural(need)} in ${s.windowDays} days to get this free` };
  }
  if (tier >= 3 && s.tier3DiscountPct > 0) {
    const cents = Math.round((full * (100 - s.tier3DiscountPct)) / 100);
    return { cents, full, label: `${dollars(cents)} (${s.tier3DiscountPct}% off)`, unlock: null };
  }
  const unlock = s.tier3DiscountPct > 0 ? `Work ${plural(s.tier3Shifts - shifts)} in ${s.windowDays} days for ${s.tier3DiscountPct}% off` : null;
  return { cents: full, full, label: dollars(full), unlock };
}

export interface WorkerGaps {
  /** Credentials due for renewal (expiring soon or lapsed); daysLeft null means missing. */
  renewals: { type: string; daysLeft: number | null }[];
  /** Skill tags the worker already has (badges or units). */
  skills: string[];
  unitsCompleted: string[];
  /** Skill tag -> number of open shifts asking for it. */
  demandedSkills: Record<string, number>;
  /** Courses the worker is already enrolled in or has requested. */
  enrolledCourseIds: string[];
}

export interface Recommendation {
  course: CourseLike;
  reason: string;
  priority: number;
}

const KIND_ORDER: Record<CourseKind, number> = { CPD: 0, REFRESHER: 1, ACCREDITED: 2 };

/** Suggests courses: renewals first, then skills that open shifts want and the worker lacks. */
export function recommend(courses: CourseLike[], gaps: WorkerGaps, skillLabels: Record<string, string>, limit = 4): Recommendation[] {
  const out: Recommendation[] = [];
  const taken = new Set(gaps.enrolledCourseIds);
  const usable = courses.filter((c) => !taken.has(c.id) && !(c.unitCode && c.kind === "ACCREDITED" && gaps.unitsCompleted.includes(c.unitCode)));

  for (const r of gaps.renewals) {
    const c = usable.find((x) => x.credentialType === r.type);
    if (!c) continue;
    const reason = r.daysLeft === null ? "You don't have this yet" : r.daysLeft <= 0 ? "Yours has lapsed" : `Yours expires in ${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"}`;
    out.push({ course: c, reason, priority: r.daysLeft === null ? 60 : r.daysLeft <= 0 ? 100 : 90 - Math.min(r.daysLeft, 89) });
  }

  for (const [skill, n] of Object.entries(gaps.demandedSkills)) {
    if (n <= 0 || gaps.skills.includes(skill)) continue;
    const c = usable.filter((x) => x.skill === skill).sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind])[0];
    if (!c) continue;
    const label = skillLabels[skill] ?? skill;
    out.push({ course: c, reason: `${n} open shift${n === 1 ? " asks" : "s ask"} for ${lcFirst(label)}`, priority: 40 + n });
  }

  const seen = new Set<string>();
  return out
    .sort((a, b) => b.priority - a.priority)
    .filter((r) => (seen.has(r.course.id) ? false : (seen.add(r.course.id), true)))
    .slice(0, limit);
}
