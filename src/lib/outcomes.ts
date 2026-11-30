/**
 * Pilot outcomes: the numbers the RTO and partners judge the pilot on. Pure calculations over
 * plain records so the same code runs in the app, the CSV export and the demo.
 */
export interface OutcomeInputs {
  workers: { id: string; studentId: string | null; name: string; cohort: string | null; stage: string; graduatedAt: Date | null; readyDone: number; readyTotal: number }[];
  shifts: { id: string; facilityId: string; createdAt: Date; startsAt: Date; endsAt: Date; status: string }[];
  bookings: { shiftId: string; workerId: string; status: string; respondedAt: Date | null }[];
  credentials: { workerId: string; type: string; status: string; expiresAt: Date | null; verifiedBy: string | null; issuedAt: Date | null }[];
  references: { status: string; wouldRehire: string | null }[];
}

export interface Outcomes {
  from: Date;
  to: Date;
  posted: number;
  filled: number;
  fillRate: number | null;
  medianHoursToFill: number | null;
  graduates: number;
  graduatesWithShift30: number;
  graduateRate30: number | null;
  medianDaysToFirstShift: number | null;
  activeWorkers: number;
  shiftsPerActiveWorker: number | null;
  repeatRate: number | null;
  renewedByRto: number;
  lapsedNow: number;
  referencesReceived: number;
  rehireRate: number | null;
  byCohort: { cohort: string; graduates: number; withShift30: number }[];
  students: StudentOutcome[];
}

export interface StudentOutcome {
  studentId: string;
  name: string;
  cohort: string;
  stage: string;
  graduatedAt: Date | null;
  firstShiftAt: Date | null;
  daysToFirstShift: number | null;
  shiftsCompleted: number;
  readiness: string;
}

const DAY = 86_400_000;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);

export function computeOutcomes(input: OutcomeInputs, from: Date, to: Date, now: Date): Outcomes {
  const shiftById = new Map(input.shifts.map((s) => [s.id, s]));
  const accepted = input.bookings.filter((b) => b.status === "ACCEPTED" && shiftById.get(b.shiftId)?.status !== "CANCELLED");

  // Shifts that started in the period.
  const inPeriod = input.shifts.filter((s) => s.status !== "CANCELLED" && s.startsAt >= from && s.startsAt < to && s.startsAt <= now);
  const filledShifts = inPeriod.filter((s) => s.status === "BOOKED");
  const fillHours = filledShifts
    .map((s) => {
      const b = accepted.find((x) => x.shiftId === s.id);
      return b?.respondedAt ? (b.respondedAt.getTime() - s.createdAt.getTime()) / 3_600_000 : null;
    })
    .filter((h): h is number => h !== null && h >= 0);

  // First completed shift per worker.
  const doneBy = new Map<string, Date[]>();
  for (const b of accepted) {
    const s = shiftById.get(b.shiftId)!;
    if (s.endsAt <= now) doneBy.set(b.workerId, [...(doneBy.get(b.workerId) ?? []), s.startsAt]);
  }
  const firstShift = (id: string) => (doneBy.get(id) ?? []).sort((a, b) => +a - +b)[0] ?? null;

  // Graduates who have had at least 30 days since graduating, graduating within the period.
  const grads = input.workers.filter((w) => w.graduatedAt && w.graduatedAt >= from && w.graduatedAt < to && now.getTime() - w.graduatedAt.getTime() >= 30 * DAY);
  const within30 = (w: (typeof grads)[number]) => {
    const f = firstShift(w.id);
    return !!f && f.getTime() - w.graduatedAt!.getTime() <= 30 * DAY;
  };
  const daysToFirst = input.workers
    .filter((w) => w.graduatedAt && firstShift(w.id))
    .map((w) => Math.max(0, Math.round((firstShift(w.id)!.getTime() - w.graduatedAt!.getTime()) / DAY)));

  // Active workers and repeat bookings in the period.
  const periodBookings = accepted.filter((b) => {
    const s = shiftById.get(b.shiftId)!;
    return s.startsAt >= from && s.startsAt < to && s.endsAt <= now;
  });
  const active = new Set(periodBookings.map((b) => b.workerId));
  const repeats = periodBookings.filter((b) => {
    const s = shiftById.get(b.shiftId)!;
    return accepted.some((o) => {
      const os = shiftById.get(o.shiftId)!;
      return o.workerId === b.workerId && os.facilityId === s.facilityId && os.startsAt < s.startsAt;
    });
  }).length;

  // Credentials.
  const renewedByRto = input.credentials.filter((c) => c.verifiedBy === "RTO record" && c.issuedAt && c.issuedAt >= from && c.issuedAt < to).length;
  const latest = new Map<string, (typeof input.credentials)[number]>();
  for (const c of input.credentials.filter((x) => x.status === "VERIFIED")) {
    const k = `${c.workerId}:${c.type}`;
    const prev = latest.get(k);
    if (!prev || (c.expiresAt?.getTime() ?? Infinity) > (prev.expiresAt?.getTime() ?? Infinity)) latest.set(k, c);
  }
  const lapsedNow = [...latest.values()].filter((c) => c.expiresAt && c.expiresAt < now).length;

  const refs = input.references.filter((r) => r.status === "SUBMITTED");
  const cohorts = [...new Set(grads.map((g) => g.cohort ?? "No cohort"))].sort();

  const students: StudentOutcome[] = input.workers.map((w) => {
    const f = firstShift(w.id);
    return {
      studentId: w.studentId ?? "", name: w.name, cohort: w.cohort ?? "", stage: w.stage, graduatedAt: w.graduatedAt, firstShiftAt: f,
      daysToFirstShift: f && w.graduatedAt ? Math.max(0, Math.round((f.getTime() - w.graduatedAt.getTime()) / DAY)) : null,
      shiftsCompleted: (doneBy.get(w.id) ?? []).length, readiness: `${w.readyDone} of ${w.readyTotal}`,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  return {
    from, to,
    posted: inPeriod.length, filled: filledShifts.length, fillRate: pct(filledShifts.length, inPeriod.length), medianHoursToFill: median(fillHours),
    graduates: grads.length, graduatesWithShift30: grads.filter(within30).length, graduateRate30: pct(grads.filter(within30).length, grads.length),
    medianDaysToFirstShift: median(daysToFirst),
    activeWorkers: active.size, shiftsPerActiveWorker: active.size ? Math.round((periodBookings.length / active.size) * 10) / 10 : null,
    repeatRate: pct(repeats, periodBookings.length),
    renewedByRto, lapsedNow,
    referencesReceived: refs.length, rehireRate: pct(refs.filter((r) => r.wouldRehire === "YES").length, refs.length),
    byCohort: cohorts.map((c) => {
      const g = grads.filter((x) => (x.cohort ?? "No cohort") === c);
      return { cohort: c, graduates: g.length, withShift30: g.filter(within30).length };
    }),
    students,
  };
}

const csvCell = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : v === null || v === undefined ? "" : String(v);
  // Quote, and stop spreadsheet formula injection from names that start with = + - @.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function outcomesCsv(o: Outcomes): string {
  const head = ["Student ID", "Name", "Cohort", "Stage", "Graduated", "First shift", "Days to first shift", "Shifts completed", "Ready to work"];
  const rows = o.students.map((s) => [s.studentId, s.name, s.cohort, s.stage, s.graduatedAt, s.firstShiftAt, s.daysToFirstShift, s.shiftsCompleted, s.readiness]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
