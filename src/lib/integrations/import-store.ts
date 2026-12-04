import "server-only";
import { db } from "../db";
import { audit } from "../data";
import { parseStudentRecords, planImport, type PlannedChange } from "./sms-import";
import { parseCheckRecords, planCheckImport } from "./checks-import";
import { openTask } from "../review";
import { CREDENTIAL_LABELS, type CredentialType } from "../compliance";

export const MAX_IMPORT_CHARS = 2_000_000;

export async function previewImport(text: string, overrides?: Record<string, number>, now = new Date()) {
  const parsed = parseStudentRecords(text, overrides);
  const existing = await db.worker.findMany({
    select: { id: true, studentId: true, email: true, name: true, unitsCompleted: true, placementHours: true, dateOfBirth: true, credentials: { select: { type: true, expiresAt: true, status: true } } },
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
export async function applyImport(text: string, actor: string, overrides?: Record<string, number>, now = new Date()) {
  const { parsed, plan } = await previewImport(text, overrides, now);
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
          name: p.name, email, phone: p.data.phone ?? "", studentId: p.studentId, cohortId: await cohortFor(p.data.course), dateOfBirth: p.data.dateOfBirth,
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
          ...(p.linkByEmail && !w.studentId ? { studentId: p.studentId } : {}),
          unitsCompleted: [...new Set([...w.unitsCompleted, ...p.newUnits])],
          placementHours: Math.max(w.placementHours, p.placementHours?.to ?? 0),
          ...(p.addBirthDate && !w.dateOfBirth ? { dateOfBirth: p.data.dateOfBirth } : {}),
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
  ...(p.linkByEmail ? { linkedByEmail: true } : {}),
  newUnits: p.newUnits,
  placementHours: p.placementHours,
  renewals: p.renewals.map((r) => ({ type: r.type, expiresAt: r.expiresAt.toISOString().slice(0, 10) })),
  ...(p.addBirthDate || (p.kind === "create" && p.data.dateOfBirth) ? { dateOfBirthAdded: true } : {}),
});

// ---------- Check records from the RTO's in-house system ----------

export async function previewChecks(text: string, overrides?: Record<string, number>, now = new Date()) {
  const parsed = parseCheckRecords(text, overrides);
  const workers = await db.worker.findMany({
    select: { id: true, studentId: true, email: true, name: true, unitsCompleted: true, credentials: { select: { type: true, status: true, number: true, expiresAt: true } } },
  });
  return { parsed, plan: planCheckImport(parsed.records, workers, now) };
}

/** Applies a check import. RTO courses go in verified; clearances go to the ops queue to confirm. */
export async function applyChecks(text: string, actor: string, overrides?: Record<string, number>, now = new Date()) {
  const { parsed, plan } = await previewChecks(text, overrides, now);
  const counts = { verified: 0, toOps: 0, units: 0, skipped: 0 };
  for (const p of plan) {
    const r = p.record;
    if (p.action === "add-unit") {
      const w = await db.worker.findUniqueOrThrow({ where: { id: p.workerId! } });
      if (!w.unitsCompleted.includes("HLTWHS005")) await db.worker.update({ where: { id: w.id }, data: { unitsCompleted: [...w.unitsCompleted, "HLTWHS005"] } });
      await audit(actor, "checks-import.unit", `worker:${w.id}`, { unit: "HLTWHS005", from: r.rawType, studentId: r.studentId || w.studentId, name: w.name, matchedBy: p.matchedBy });
      counts.units++;
    } else if (p.action === "add-verified" || p.action === "add-pending") {
      const type = r.type as CredentialType;
      const verified = p.action === "add-verified";
      const c = await db.credential.create({
        data: {
          workerId: p.workerId!, type, status: verified ? "VERIFIED" : "PENDING", number: r.number, issuedAt: r.issuedAt, expiresAt: r.expiresAt,
          verifiedBy: verified ? "RTO record" : null, addedBy: "rto import", state: type === "WWCC" ? "NSW" : null,
        },
      });
      if (!verified) await openTask(db, "CREDENTIAL", c.id, p.workerId!, `${CREDENTIAL_LABELS[type]} from RTO records to confirm`, now);
      await audit(actor, `checks-import.${verified ? "verified" : "pending"}`, `credential:${c.id}`, { type, studentId: r.studentId || null, name: p.workerName, matchedBy: p.matchedBy });
      if (verified) counts.verified++;
      else counts.toOps++;
    } else counts.skipped++;
  }
  return { counts, errors: parsed.errors.length };
}
