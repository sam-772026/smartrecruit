import "server-only";
import { db } from "../db";
import { audit } from "../data";
import { parseStudentRecords, planImport, type PlannedChange } from "./sms-import";

export const MAX_IMPORT_CHARS = 2_000_000;

export async function previewImport(text: string, now = new Date()) {
  const parsed = parseStudentRecords(text);
  const existing = await db.worker.findMany({
    select: { id: true, studentId: true, name: true, unitsCompleted: true, placementHours: true, credentials: { select: { type: true, expiresAt: true, status: true } } },
  });
  return { parsed, plan: planImport(parsed.students, existing, now) };
}

/** Matches a course column ("CHC33021" or the full title) to a cohort; the newest intake wins. */
async function cohortFor(course: string | null) {
  if (!course) return null;
  const code = course.trim().split(/\s+/)[0].toUpperCase();
  const cohorts = await db.cohort.findMany({ orderBy: { intake: "desc" } });
  return cohorts.find((c) => c.course.toUpperCase().startsWith(code))?.id ?? null;
}

/**
 * Applies an import. The plan is worked out again here from the file, never taken from the browser.
 * Only adds: units are merged, placement hours only go up, and RTO-issued first aid and CPR are recorded.
 */
export async function applyImport(text: string, actor: string, now = new Date()) {
  const { parsed, plan } = await previewImport(text, now);
  const counts = { created: 0, updated: 0, unchanged: 0, skipped: 0 };
  for (const p of plan) {
    if (p.kind === "unchanged") { counts.unchanged++; continue; }
    const creds = p.renewals.map((r) => ({
      type: r.type, status: "VERIFIED" as const, issuedAt: r.completedOn, expiresAt: r.expiresAt, verifiedBy: "RTO record", addedBy: "rto import",
    }));
    if (p.kind === "create") {
      const email = p.data.email ?? `${p.studentId.toLowerCase()}@students.invalid`;
      if (await db.worker.findUnique({ where: { email } })) { counts.skipped++; continue; }
      const w = await db.worker.create({
        data: {
          name: p.name, email, phone: p.data.phone ?? "", studentId: p.studentId, cohortId: await cohortFor(p.data.course),
          suburb: p.data.suburb ?? "", lat: -33.815, lng: 151.0, // campus until the student adds their suburb
          unitsCompleted: p.newUnits, placementHours: p.placementHours?.to ?? 0, credentials: { create: creds },
        },
      });
      await audit(actor, "import.created", `worker:${w.id}`, summary(p));
      counts.created++;
    } else {
      const w = await db.worker.findUniqueOrThrow({ where: { id: p.workerId! } });
      await db.worker.update({
        where: { id: w.id },
        data: {
          unitsCompleted: [...new Set([...w.unitsCompleted, ...p.newUnits])],
          placementHours: Math.max(w.placementHours, p.placementHours?.to ?? 0),
          credentials: { create: creds },
        },
      });
      await audit(actor, "import.updated", `worker:${w.id}`, summary(p));
      counts.updated++;
    }
  }
  return { counts, errors: parsed.errors.length };
}

const summary = (p: PlannedChange) => ({
  studentId: p.studentId,
  newUnits: p.newUnits,
  placementHours: p.placementHours,
  renewals: p.renewals.map((r) => ({ type: r.type, expiresAt: r.expiresAt.toISOString().slice(0, 10) })),
});
