import "server-only";
import { db } from "./db";
import { loadAllWorkers, toMatchWorker } from "./data";
import { readiness } from "./compliance";
import { computeOutcomes } from "./outcomes";

export const PERIODS = { "30": "Last 30 days", "90": "Last 90 days", "365": "Last 12 months" } as const;
export type Period = keyof typeof PERIODS;
export const asPeriod = (v: string | null | undefined): Period => (v && v in PERIODS ? (v as Period) : "90");

/** Pilot targets agreed in the spec. */
export const TARGETS = { fillRate: 70, graduateRate30: 50 };

export async function loadOutcomes(period: Period, now = new Date()) {
  const from = new Date(now.getTime() - Number(period) * 86_400_000);
  const [workers, shifts, bookings, references] = await Promise.all([
    loadAllWorkers(),
    db.shift.findMany({ select: { id: true, facilityId: true, createdAt: true, startsAt: true, endsAt: true, status: true } }),
    db.booking.findMany({ select: { shiftId: true, workerId: true, status: true, respondedAt: true } }),
    db.placementReference.findMany({ select: { status: true, wouldRehire: true } }),
  ]);
  return computeOutcomes(
    {
      workers: workers.map((w) => {
        const mw = toMatchWorker(w, null, now);
        const items = readiness({ ...mw, interviewDone: w.interviewDone, videoIntroDone: w.videoIntroDone, placementHours: w.placementHours }, now);
        return {
          id: w.id, studentId: w.studentId, name: w.name, cohort: w.cohort ? `${w.cohort.course.split(" ")[0]} ${w.cohort.intake}` : null,
          stage: w.stage, graduatedAt: w.graduatedAt, readyDone: items.filter((i) => i.done).length, readyTotal: items.length,
        };
      }),
      shifts,
      bookings,
      credentials: workers.flatMap((w) => w.credentials.map((c) => ({ workerId: w.id, type: c.type, status: c.status, expiresAt: c.expiresAt, verifiedBy: c.verifiedBy, issuedAt: c.issuedAt }))),
      references,
    },
    from,
    now,
    now,
  );
}
