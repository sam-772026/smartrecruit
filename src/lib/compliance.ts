/**
 * Compliance hard filters. A worker who fails any rule is never shown for the shift.
 * Block, don't warn. Rules are from the product spec and still need legal sign-off.
 */

export type Role = "PERSONAL_CARE" | "DISABILITY_SUPPORT" | "ENROLLED_NURSE" | "REGISTERED_NURSE";
export type Setting = "AGED_CARE" | "NDIS" | "COMMUNITY";
export type VisaType = "CITIZEN" | "PERMANENT_RESIDENT" | "STUDENT" | "OTHER_WORK_VISA";
export type CredentialType =
  | "NDIS_SCREENING"
  | "POLICE_CHECK"
  | "WWCC"
  | "AHPRA"
  | "VISA_WORK_RIGHTS"
  | "FIRST_AID"
  | "CPR"
  | "FLU_VACCINE"
  | "CODE_OF_CONDUCT";

export interface CredentialLike {
  type: CredentialType;
  status: "PENDING" | "VERIFIED" | "REJECTED";
  expiresAt: Date | null;
}

export interface BookedShiftLike {
  startsAt: Date;
  endsAt: Date;
}

export interface WorkerLike {
  id: string;
  visaType: VisaType;
  qualifiedRoles: Role[];
  credentials: CredentialLike[];
  /** Shifts the worker has accepted (past and future). */
  acceptedShifts: BookedShiftLike[];
  /** Course break for student visa holders; uncapped inside it. */
  breakStart?: Date | null;
  breakEnd?: Date | null;
}

export interface ShiftLike {
  role: Role;
  setting: Setting;
  startsAt: Date;
  endsAt: Date;
  involvesChildren: boolean;
}

export interface Blocker {
  code: string;
  message: string;
}

export const STUDENT_VISA_FORTNIGHT_CAP_HOURS = 48;

export const CREDENTIAL_LABELS: Record<CredentialType, string> = {
  NDIS_SCREENING: "NDIS Worker Screening Check",
  POLICE_CHECK: "National police check",
  WWCC: "Working With Children Check",
  AHPRA: "AHPRA registration",
  VISA_WORK_RIGHTS: "Visa work rights (VEVO)",
  FIRST_AID: "First aid",
  CPR: "CPR",
  FLU_VACCINE: "Influenza vaccination",
  CODE_OF_CONDUCT: "Code of Conduct and worker orientation",
};

export const ROLE_LABELS: Record<Role, string> = {
  PERSONAL_CARE: "Personal care worker",
  DISABILITY_SUPPORT: "Disability support worker",
  ENROLLED_NURSE: "Enrolled nurse",
  REGISTERED_NURSE: "Registered nurse",
};

export const SETTING_LABELS: Record<Setting, string> = {
  AGED_CARE: "Aged care",
  NDIS: "NDIS",
  COMMUNITY: "Community health",
};

/** A credential is valid for a shift if verified and not expiring before the shift ends. */
export function isValidFor(c: CredentialLike | undefined, until: Date): boolean {
  if (!c || c.status !== "VERIFIED") return false;
  return c.expiresAt === null || c.expiresAt.getTime() >= until.getTime();
}

function best(worker: WorkerLike, type: CredentialType, until: Date): CredentialLike | undefined {
  const all = worker.credentials.filter((c) => c.type === type);
  return all.find((c) => isValidFor(c, until)) ?? all[0];
}

function describeMissing(c: CredentialLike | undefined, label: string, until: Date): string {
  if (!c) return `${label} missing`;
  if (c.status === "PENDING") return `${label} awaiting verification`;
  if (c.status === "REJECTED") return `${label} rejected`;
  if (c.expiresAt && c.expiresAt < until) return `${label} expires before the shift ends`;
  return `${label} not valid`;
}

/** Which credentials a shift requires. "anyOf" groups mean one of them is enough. */
export function requiredCredentials(shift: ShiftLike, visaType: VisaType): CredentialType[][] {
  const req: CredentialType[][] = [["FIRST_AID"], ["CPR"], ["CODE_OF_CONDUCT"]];
  if (shift.setting === "NDIS") req.push(["NDIS_SCREENING"]);
  // Aged care accepts either a police check or an NDIS worker screening clearance.
  if (shift.setting === "AGED_CARE") req.push(["POLICE_CHECK", "NDIS_SCREENING"]);
  if (shift.setting === "COMMUNITY") req.push(["POLICE_CHECK"]);
  if (shift.involvesChildren) req.push(["WWCC"]);
  if (shift.role === "ENROLLED_NURSE" || shift.role === "REGISTERED_NURSE") req.push(["AHPRA"]);
  if (visaType === "STUDENT" || visaType === "OTHER_WORK_VISA") req.push(["VISA_WORK_RIGHTS"]);
  return req;
}

export function hoursBetween(a: Date, b: Date): number {
  return (b.getTime() - a.getTime()) / 3_600_000;
}

/**
 * Student visa rule: no more than 48 hours in any 14-day period starting on a Monday.
 * Because every Monday starts a period, we check each Monday-start window that overlaps the shift.
 * Dates are evaluated in Sydney time.
 */
const TZ = "Australia/Sydney";
const DAY_MS = 24 * 3_600_000;

/** Offset of Sydney from UTC, in ms, at the given instant. */
function tzOffsetMs(d: Date): number {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(d);
  const n = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** Sydney midnight at the start of the Monday on or before d. */
export function mondayOnOrBefore(d: Date): Date {
  const local = new Date(d.getTime() + tzOffsetMs(d));
  const dow = (local.getUTCDay() + 6) % 7; // Monday = 0
  const localMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - dow * DAY_MS;
  // Convert local midnight back to an instant using the offset at that time.
  const guess = new Date(localMidnight - tzOffsetMs(new Date(localMidnight)));
  return new Date(localMidnight - tzOffsetMs(guess));
}

/** Every Monday-start 14-day window that overlaps [start, end). */
export function fortnightsTouching(start: Date, end: Date): { start: Date; end: Date }[] {
  const out: { start: Date; end: Date }[] = [];
  let m = mondayOnOrBefore(new Date(start.getTime() - 13 * DAY_MS));
  while (m < end) {
    const fEnd = mondayOnOrBefore(new Date(m.getTime() + 14 * DAY_MS + 12 * 3_600_000));
    if (fEnd > start) out.push({ start: m, end: fEnd });
    m = mondayOnOrBefore(new Date(m.getTime() + 7 * DAY_MS + 12 * 3_600_000));
  }
  return out;
}

/** Hours of the given shifts that fall inside [start, end). */
export function hoursWithin(shifts: BookedShiftLike[], start: Date, end: Date): number {
  let total = 0;
  for (const s of shifts) {
    const a = Math.max(s.startsAt.getTime(), start.getTime());
    const b = Math.min(s.endsAt.getTime(), end.getTime());
    if (b > a) total += (b - a) / 3_600_000;
  }
  return total;
}

export function inBreak(worker: WorkerLike, d: Date): boolean {
  return !!(worker.breakStart && worker.breakEnd && d >= worker.breakStart && d < worker.breakEnd);
}

/** Visa hours used and left in each fortnight the shift touches. */
export function visaHoursCheck(worker: WorkerLike, shift: ShiftLike): Blocker | null {
  if (worker.visaType !== "STUDENT") return null;
  for (const f of fortnightsTouching(shift.startsAt, shift.endsAt)) {
    if (inBreak(worker, f.start) && inBreak(worker, new Date(f.end.getTime() - 1))) continue;
    const used = hoursWithin(worker.acceptedShifts, f.start, f.end);
    const adding = hoursWithin([shift], f.start, f.end);
    if (used + adding > STUDENT_VISA_FORTNIGHT_CAP_HOURS) {
      const left = Math.max(0, STUDENT_VISA_FORTNIGHT_CAP_HOURS - used);
      return {
        code: "VISA_HOURS_CAP",
        message: `Student visa cap: ${fmtH(used)} of 48 hours used in the fortnight from ${f.start.toLocaleDateString("en-AU", { timeZone: TZ })}, ${fmtH(left)} left, shift needs ${fmtH(adding)}`,
      };
    }
  }
  return null;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function fmtH(h: number): string {
  return `${Math.round(h * 10) / 10}h`;
}

export function overlaps(a: BookedShiftLike, b: BookedShiftLike): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

/** All reasons a worker cannot take this shift. Empty means eligible. */
export function checkEligibility(worker: WorkerLike, shift: ShiftLike): Blocker[] {
  const blockers: Blocker[] = [];

  if (!worker.qualifiedRoles.includes(shift.role)) {
    blockers.push({ code: "NOT_QUALIFIED", message: `Not qualified as ${ROLE_LABELS[shift.role].toLowerCase()}` });
  }

  for (const group of requiredCredentials(shift, worker.visaType)) {
    const ok = group.some((t) => isValidFor(best(worker, t, shift.endsAt), shift.endsAt));
    if (!ok) {
      const t = group[0];
      const label = group.map((g) => CREDENTIAL_LABELS[g]).join(" or ");
      blockers.push({ code: `CRED_${t}`, message: describeMissing(best(worker, t, shift.endsAt), label, shift.endsAt) });
    }
  }

  const visa = visaHoursCheck(worker, shift);
  if (visa) blockers.push(visa);

  if (worker.acceptedShifts.some((s) => overlaps(s, shift))) {
    blockers.push({ code: "CLASH", message: "Already booked for an overlapping shift" });
  }

  return blockers;
}

/** "Ready to work" checklist: what a student still needs before they can take a first shift. */
export interface ReadinessItem {
  key: string;
  label: string;
  done: boolean;
  detail: string;
}

export function readiness(
  worker: WorkerLike & { interviewDone: boolean; videoIntroDone: boolean; placementHours: number },
  now: Date,
  requiredPlacementHours = 120,
): ReadinessItem[] {
  const items: ReadinessItem[] = [];
  const cred = (type: CredentialType, hint: string) => {
    const c = best(worker, type, now);
    const done = isValidFor(c, now);
    items.push({
      key: type,
      label: CREDENTIAL_LABELS[type],
      done,
      detail: done ? (c?.expiresAt ? `Valid until ${c.expiresAt.toLocaleDateString("en-AU")}` : "Verified") : `${cap(describeMissing(c, "", now).trim())}. ${hint}`,
    });
  };
  cred("NDIS_SCREENING", "Apply through your state worker screening unit and link CareMatch as employer.");
  cred("POLICE_CHECK", "Order through our accredited police check provider.");
  cred("FIRST_AID", "Book HLTAID011 at the RTO.");
  cred("CPR", "Book HLTAID009 at the RTO.");
  cred("CODE_OF_CONDUCT", "Complete the 20 minute orientation module in the app.");
  if (worker.visaType === "STUDENT" || worker.visaType === "OTHER_WORK_VISA") {
    cred("VISA_WORK_RIGHTS", "Upload your visa grant so we can run a VEVO check.");
  }
  items.push({
    key: "PLACEMENT",
    label: "Placement hours",
    done: worker.placementHours >= requiredPlacementHours,
    detail: `${worker.placementHours} of ${requiredPlacementHours} hours signed off`,
  });
  items.push({
    key: "INTERVIEW",
    label: "AI screening interview",
    done: worker.interviewDone,
    detail: worker.interviewDone ? "Completed" : "10 to 15 minutes, on your phone",
  });
  items.push({
    key: "VIDEO",
    label: "Video intro",
    done: worker.videoIntroDone,
    detail: worker.videoIntroDone ? "Recorded" : "60 to 120 seconds, re-record as often as you like",
  });
  return items;
}

/**
 * Credentials expiring within the window, for 60/30/7 day reminders. A credential that has already
 * been renewed (a later verified one of the same type exists) is left out.
 */
export function expiringSoon<T extends CredentialLike>(creds: T[], now: Date, days = 60): T[] {
  const limit = now.getTime() + days * 86_400_000;
  const renewed = (c: T) =>
    creds.some((o) => o !== c && o.type === c.type && o.status === "VERIFIED" && (!o.expiresAt || o.expiresAt.getTime() > c.expiresAt!.getTime()));
  return creds.filter((c) => c.status === "VERIFIED" && c.expiresAt && c.expiresAt.getTime() >= now.getTime() && c.expiresAt.getTime() <= limit && !renewed(c));
}
