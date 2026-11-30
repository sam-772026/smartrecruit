import "server-only";
import { db } from "./db";
import { expiringSoon } from "./compliance";
import { SKILL_LABELS, UNIT_SKILLS } from "./matching";
import { DEFAULT_SETTINGS, nextTier, priceFor, recommend, shiftsInWindow, tierFor, type CourseLike, type Settings } from "./upskill";

export async function loadUpskillSettings(): Promise<Settings> {
  const row = await db.upskillSettings.findUnique({ where: { id: "default" } });
  return row ?? DEFAULT_SETTINGS;
}

/** Completed shifts in the window for each worker, for lists in the RTO console. */
export async function activeShiftCounts(s: Settings, now: Date): Promise<Map<string, number>> {
  const from = new Date(now.getTime() - s.windowDays * 86_400_000);
  const rows = await db.booking.groupBy({
    by: ["workerId"],
    where: { status: "ACCEPTED", shift: { status: { not: "CANCELLED" }, endsAt: { gt: from, lte: now } } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.workerId, r._count._all]));
}

/** Everything the worker's courses page and home nudge need. */
export async function workerUpskill(workerId: string, now: Date) {
  const s = await loadUpskillSettings();
  const [worker, courses, openShifts] = await Promise.all([
    db.worker.findUniqueOrThrow({
      where: { id: workerId },
      include: {
        credentials: true,
        badges: { where: { revokedAt: null } },
        bookings: { where: { status: "ACCEPTED", shift: { status: { not: "CANCELLED" } } }, include: { shift: { select: { endsAt: true } } } },
        courseEnrolments: { where: { status: { not: "CANCELLED" } }, include: { course: true }, orderBy: { createdAt: "desc" } },
      },
    }),
    db.course.findMany({ where: { active: true }, orderBy: [{ kind: "asc" }, { title: "asc" }] }),
    db.shift.findMany({ where: { status: "OPEN", startsAt: { gt: now } }, select: { skills: true } }),
  ]);

  const shifts = shiftsInWindow(worker.bookings.map((b) => b.shift.endsAt), now, s.windowDays);
  const tier = tierFor(shifts, s);
  const demandedSkills: Record<string, number> = {};
  for (const sh of openShifts) for (const k of sh.skills) demandedSkills[k] = (demandedSkills[k] ?? 0) + 1;

  const verified = worker.credentials.filter((c) => c.status === "VERIFIED");
  const latest = new Map<string, (typeof verified)[number]>();
  for (const c of verified) {
    const cur = latest.get(c.type);
    if (!cur || (c.expiresAt ?? new Date(8.64e15)) > (cur.expiresAt ?? new Date(8.64e15))) latest.set(c.type, c);
  }
  const renewals = [
    ...[...latest.values()].filter((c) => c.expiresAt && c.expiresAt < now).map((c) => ({ type: c.type, daysLeft: 0 })),
    ...expiringSoon([...latest.values()], now).map((c) => ({ type: c.type, daysLeft: Math.ceil((c.expiresAt!.getTime() - now.getTime()) / 86_400_000) })),
  ];
  const skills = [...new Set([...worker.badges.map((b) => b.skill), ...worker.unitsCompleted.flatMap((u) => UNIT_SKILLS[u] ?? [])])];

  const enrolledCourseIds = worker.courseEnrolments.map((e) => e.courseId);
  const recs = recommend(courses as CourseLike[], { renewals, skills, unitsCompleted: worker.unitsCompleted, demandedSkills, enrolledCourseIds }, SKILL_LABELS);
  const price = (c: CourseLike) => priceFor(c, tier, shifts, s);

  return { settings: s, shifts, tier, next: nextTier(shifts, s), courses: courses as CourseLike[], recs, price, enrolments: worker.courseEnrolments };
}
