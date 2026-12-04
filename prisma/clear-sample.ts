/**
 * Removes the fictional sample data (from `npm run db:seed`) from a database that also holds real
 * records, and nothing else. Real students, imported records, staff accounts, job candidates, the
 * course catalogue and the activity log are kept.
 *
 *   npm run -s clear-sample            shows what would be removed; changes nothing
 *   npm run -s clear-sample -- --yes   removes it, all at once (if anything fails, nothing changes)
 *
 * On the server: bash deploy/compose.sh exec app npm run -s clear-sample
 */
import { PrismaClient } from "@prisma/client";
import { isEmptyPlan, planSampleClear, SAMPLE_ACTOR, SAMPLE_WORKERS, sampleWorkerEmail, type ClearPlan, type Snapshot } from "../src/lib/sample-data";

const db = new PrismaClient();

async function snapshot(): Promise<Snapshot> {
  const emails = SAMPLE_WORKERS.map((w) => sampleWorkerEmail(w.key));
  const [workers, touchedCreds, touchedLog, facilities, shifts, bookings, favourites, references, notifications, cohorts, refreshers, hiringRoles] = await Promise.all([
    db.worker.findMany({ select: { id: true, name: true, email: true, cohortId: true } }),
    db.credential.findMany({ where: { addedBy: "rto import", worker: { email: { in: emails } } }, select: { workerId: true } }),
    db.auditEvent.findMany({ where: { OR: [{ action: { startsWith: "import." } }, { action: { startsWith: "checks-import." } }] }, select: { subject: true } }),
    db.facility.findMany({ select: { id: true, name: true } }),
    db.shift.findMany({ select: { id: true, facilityId: true, bookings: { select: { id: true, workerId: true } } } }),
    db.booking.findMany({ select: { id: true, workerId: true, shiftId: true } }),
    db.favourite.findMany({ select: { facilityId: true, workerId: true } }),
    db.placementReference.findMany({ select: { id: true, workerId: true, facilityId: true } }),
    db.notification.findMany({ where: { kind: { in: ["shift", "urgent"] } }, select: { id: true, workerId: true, link: true, dedupeKey: true } }),
    db.cohort.findMany({ select: { id: true, course: true, intake: true, breakStart: true } }),
    db.refresherSession.findMany({ select: { id: true, location: true, bookings: { select: { workerId: true } } } }),
    db.hiringRole.findMany({ select: { id: true, title: true, createdBy: true, candidates: { select: { id: true, invitedBy: true } } } }),
  ]);
  const touched = new Set([...touchedCreds.map((c) => c.workerId), ...touchedLog.map((e) => e.subject.replace(/^worker:/, ""))]);
  return {
    workers: workers.map((w) => ({ ...w, importTouched: touched.has(w.id) })),
    facilities, shifts, bookings, favourites, references, notifications, cohorts,
    refreshers: refreshers.map((r) => ({ id: r.id, location: r.location, bookingWorkerIds: r.bookings.map((b) => b.workerId) })),
    hiringRoles,
  };
}

function describe(p: ClearPlan, snap: Snapshot) {
  const others = snap.workers.length - p.workerIds.length - p.keptWorkers.length;
  const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  const lines = [
    `  ${n(p.workerIds.length, "sample person", "sample people")}${p.workerNames.length ? `: ${p.workerNames.join(", ")}` : ""}`,
    "    (with their checks, badges, interviews, video intros, references, alerts and course requests)",
    `  ${n(p.facilityIds.length, "sample facility", "sample facilities")} and ${n(p.shiftIds.length, "shift")} posted at them`,
    `  ${n(p.refresherIds.length, "sample refresher session")}`,
    `  ${n(p.candidateIds.length, "sample job candidate")}${p.roleIds.length ? ` and ${n(p.roleIds.length, "sample hiring role")}` : ""}`,
    `  ${n(p.cohortIds.length, "sample cohort")} with nobody else in it`,
  ];
  if (p.realBookingsOnSampleShifts) lines.push(`  ${n(p.realBookingsOnSampleShifts, "booking")} by real people on sample shifts (the shifts weren't real)`);
  if (p.notificationIds.length) lines.push(`  ${n(p.notificationIds.length, "alert")} sent to real people about sample shifts`);
  if (p.referenceUnlinkIds.length) lines.push(`  ${n(p.referenceUnlinkIds.length, "real reference")} will keep its facility name but no longer link to a sample facility`);
  const keep = [`  ${n(others, "real person", "real people")}, staff accounts, the course catalogue and the activity log are not touched.`];
  const keptRoles = snap.hiringRoles.filter((r) => r.createdBy === SAMPLE_ACTOR && !p.roleIds.includes(r.id));
  if (keptRoles.length) keep.push(`  Kept the sample hiring role \"${keptRoles[0].title}\" because you invited real candidates to it.`);
  if (p.keptCohorts.length) keep.push(`  Kept ${p.keptCohorts.join(" and ")} because real students are in it${p.cohortBreakClearIds.length ? "; its made-up course-break dates are cleared" : ""}.`);
  if (p.keptWorkers.length) keep.push(`  NOT removed, because your imported records were added to them: ${p.keptWorkers.join(", ")}. Check these by hand.`);
  return `Removes:\n${lines.join("\n")}\n\nKeeps:\n${keep.join("\n")}`;
}

async function apply(p: ClearPlan) {
  await db.$transaction(async (tx) => {
    for (const f of p.favourites) await tx.favourite.deleteMany({ where: f });
    await tx.booking.deleteMany({ where: { id: { in: p.bookingIds } } });
    await tx.notification.deleteMany({ where: { id: { in: p.notificationIds } } });
    await tx.placementReference.updateMany({ where: { id: { in: p.referenceUnlinkIds } }, data: { facilityId: null } });
    await tx.shift.deleteMany({ where: { id: { in: p.shiftIds } } }); // their bookings go with them
    await tx.refresherSession.deleteMany({ where: { id: { in: p.refresherIds } } });
    await tx.roleCandidate.deleteMany({ where: { id: { in: p.candidateIds } } });
    await tx.studentSignup.deleteMany({ where: { consentVersion: "sample" } });
    await tx.hiringRole.deleteMany({ where: { id: { in: p.roleIds } } });
    // Everything that belongs to a person (checks, badges, interviews, alerts...) goes with them.
    await tx.worker.deleteMany({ where: { id: { in: p.workerIds } } });
    await tx.placementReference.updateMany({ where: { facilityId: { in: p.facilityIds } }, data: { facilityId: null } });
    await tx.facility.deleteMany({ where: { id: { in: p.facilityIds } } });
    await tx.cohort.updateMany({ where: { id: { in: p.cohortBreakClearIds } }, data: { breakStart: null, breakEnd: null } });
    await tx.cohort.deleteMany({ where: { id: { in: p.cohortIds } } });
    await tx.auditEvent.create({
      data: {
        actor: "server", action: "sample-data.cleared", subject: "database", staffName: "Server command line",
        detail: { people: p.workerIds.length, facilities: p.facilityIds.length, shifts: p.shiftIds.length, refreshers: p.refresherIds.length, candidates: p.candidateIds.length, cohorts: p.cohortIds.length, keptForChecking: p.keptWorkers },
      },
    });
  }, { timeout: 120_000 });
}

async function main() {
  const yes = process.argv.includes("--yes");
  const snap = await snapshot();
  const plan = planSampleClear(snap);
  if (isEmptyPlan(plan)) {
    console.log("No sample data found. Nothing to remove.");
    if (plan.keptWorkers.length) console.log(`Sample people left for you to check by hand: ${plan.keptWorkers.join(", ")}`);
    return;
  }
  console.log(`\n${describe(plan, snap)}\n`);
  if (!yes) {
    console.log("Nothing has been changed. To remove it, run the same command with  -- --yes  on the end.");
    return;
  }
  await apply(plan);
  console.log("Done. The sample data has been removed.");
}

main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
