/**
 * The fictional sample people and places that `prisma/seed.ts` creates, and the plan for removing
 * them from a database that also holds real records (`prisma/clear-sample.ts`).
 *
 * A record counts as sample data only when it matches these exact names and addresses, so real
 * students, staff, candidates and logs are never picked up. Keep this in step with the seed.
 */

export const SAMPLE_WORKERS: readonly { key: string; name: string }[] = [
  { key: "nikos", name: "Nikos Papadopoulos" },
  { key: "priya", name: "Priya Sharma" },
  { key: "amara", name: "Amara Okafor" },
  { key: "linh", name: "Linh Tran" },
  { key: "fatima", name: "Fatima Haddad" },
  { key: "daniel", name: "Daniel Reyes" },
  { key: "tom", name: "Tom Wilson" },
  { key: "mei", name: "Mei Chen" },
  { key: "aisha", name: "Aisha Rahman" },
  { key: "josh", name: "Josh Taylor" },
  { key: "grace", name: "Grace Kim" },
  { key: "sione", name: "Sione Taufa" },
  { key: "ruby", name: "Ruby Singh" },
];

export const sampleWorkerEmail = (key: string) => `${key}@example.com`;

export const SAMPLE_FACILITIES = ["Banksia Gardens Aged Care", "Riverside SIL Homes", "Westmead Community Care", "Wattle Grove Residential Care"] as const;

export const SAMPLE_COHORTS: readonly { course: string; intake: string }[] = [
  { course: "CHC33021 Certificate III in Individual Support", intake: "2026 T2" },
  { course: "CHC43121 Certificate IV in Disability Support", intake: "2026 T1" },
];

export const SAMPLE_REFRESHER_LOCATION = "Parramatta campus, Level 2, 10 Smith St";

/** Who "created" the sample hiring role and invited its sample candidates. */
export const SAMPLE_ACTOR = "rto:seed";

/** Sample data may be loaded only on a computer for development, or on a site marked as a demo. */
export function sampleDataAllowed(env: Record<string, string | undefined>) {
  return env.NODE_ENV !== "production" || env.SAMPLE_DATA === "yes";
}

// ---------- Planning a clear ----------

export type Snapshot = {
  workers: { id: string; name: string; email: string; cohortId: string | null; importTouched: boolean }[];
  facilities: { id: string; name: string }[];
  shifts: { id: string; facilityId: string; bookings: { id: string; workerId: string }[] }[];
  bookings: { id: string; workerId: string; shiftId: string }[];
  favourites: { facilityId: string; workerId: string }[];
  references: { id: string; workerId: string; facilityId: string | null }[];
  notifications: { id: string; workerId: string; link: string | null; dedupeKey: string | null }[];
  cohorts: { id: string; course: string; intake: string; breakStart: Date | null }[];
  refreshers: { id: string; location: string; bookingWorkerIds: string[] }[];
  hiringRoles: { id: string; title: string; createdBy: string; candidates: { id: string; invitedBy: string }[] }[];
};

export type ClearPlan = {
  workerIds: string[];
  workerNames: string[];
  /** Sample people that an import from the RTO's records has added to: left alone for a person to check. */
  keptWorkers: string[];
  facilityIds: string[];
  shiftIds: string[];
  /** Bookings of sample workers on shifts that are not themselves being removed. */
  bookingIds: string[];
  /** Real people's bookings on sample shifts, removed with the shift. */
  realBookingsOnSampleShifts: number;
  favourites: { facilityId: string; workerId: string }[];
  /** Real people's references that pointed at a sample facility: the link is removed, the reference kept. */
  referenceUnlinkIds: string[];
  /** Real people's alerts about sample shifts. */
  notificationIds: string[];
  cohortIds: string[];
  /** Sample cohorts that real students were imported into: kept, with the sample course-break dates cleared. */
  cohortBreakClearIds: string[];
  keptCohorts: string[];
  refresherIds: string[];
  candidateIds: string[];
  roleIds: string[];
};

export function planSampleClear(s: Snapshot): ClearPlan {
  const sampleByEmail = new Map(SAMPLE_WORKERS.map((w) => [sampleWorkerEmail(w.key), w.name]));
  const matches = s.workers.filter((w) => sampleByEmail.get(w.email.toLowerCase()) === w.name);
  const keptWorkers = matches.filter((w) => w.importTouched).map((w) => w.name);
  const removing = matches.filter((w) => !w.importTouched);
  const workerIds = new Set(removing.map((w) => w.id));

  const facilityIds = new Set(s.facilities.filter((f) => (SAMPLE_FACILITIES as readonly string[]).includes(f.name)).map((f) => f.id));
  const sampleShifts = s.shifts.filter((sh) => facilityIds.has(sh.facilityId));
  const shiftIds = new Set(sampleShifts.map((sh) => sh.id));
  const realBookingsOnSampleShifts = sampleShifts.flatMap((sh) => sh.bookings).filter((b) => !workerIds.has(b.workerId)).length;
  const bookingIds = s.bookings.filter((b) => workerIds.has(b.workerId) && !shiftIds.has(b.shiftId)).map((b) => b.id);

  const favourites = s.favourites.filter((f) => facilityIds.has(f.facilityId) || workerIds.has(f.workerId));
  const referenceUnlinkIds = s.references.filter((r) => !workerIds.has(r.workerId) && r.facilityId && facilityIds.has(r.facilityId)).map((r) => r.id);
  const shiftIdList = [...shiftIds];
  const notificationIds = s.notifications
    .filter((n) => !workerIds.has(n.workerId) && shiftIdList.some((id) => n.link?.includes(id) || n.dedupeKey?.includes(id)))
    .map((n) => n.id);

  const sampleCohorts = s.cohorts.filter((c) => SAMPLE_COHORTS.some((sc) => sc.course === c.course && sc.intake === c.intake));
  const stillUsed = (cohortId: string) => s.workers.some((w) => w.cohortId === cohortId && !workerIds.has(w.id));
  const cohortIds = sampleCohorts.filter((c) => !stillUsed(c.id)).map((c) => c.id);
  const kept = sampleCohorts.filter((c) => stillUsed(c.id));

  const refresherIds = s.refreshers
    .filter((r) => r.location === SAMPLE_REFRESHER_LOCATION && r.bookingWorkerIds.every((id) => workerIds.has(id)))
    .map((r) => r.id);

  const candidateIds: string[] = [];
  const roleIds: string[] = [];
  for (const role of s.hiringRoles.filter((r) => r.createdBy === SAMPLE_ACTOR)) {
    const sample = role.candidates.filter((c) => c.invitedBy === SAMPLE_ACTOR);
    candidateIds.push(...sample.map((c) => c.id));
    if (sample.length === role.candidates.length) roleIds.push(role.id);
  }

  return {
    workerIds: [...workerIds],
    workerNames: removing.map((w) => w.name),
    keptWorkers,
    facilityIds: [...facilityIds],
    shiftIds: shiftIdList,
    bookingIds,
    realBookingsOnSampleShifts,
    favourites,
    referenceUnlinkIds,
    notificationIds,
    cohortIds,
    cohortBreakClearIds: kept.filter((c) => c.breakStart).map((c) => c.id),
    keptCohorts: kept.map((c) => `${c.course} (${c.intake})`),
    refresherIds,
    candidateIds,
    roleIds,
  };
}

export function isEmptyPlan(p: ClearPlan) {
  return !p.workerIds.length && !p.facilityIds.length && !p.shiftIds.length && !p.bookingIds.length && !p.favourites.length &&
    !p.referenceUnlinkIds.length && !p.notificationIds.length && !p.cohortIds.length && !p.cohortBreakClearIds.length &&
    !p.refresherIds.length && !p.candidateIds.length && !p.roleIds.length;
}
