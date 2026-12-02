import "server-only";
import { db } from "./db";
import type { MatchShift, MatchWorker } from "./matching";
import type { Prisma } from "@prisma/client";

export const workerInclude = {
  credentials: true,
  badges: { where: { revokedAt: null } },
  cohort: true,
  references: { where: { status: "SUBMITTED" }, orderBy: { submittedAt: "desc" } },
  favouritedBy: true,
  bookings: { where: { status: "ACCEPTED" }, include: { shift: true } },
} satisfies Prisma.WorkerInclude;

export type WorkerFull = Prisma.WorkerGetPayload<{ include: typeof workerInclude }>;

export function toMatchWorker(w: WorkerFull, facilityId: string | null, now = new Date()): MatchWorker {
  const accepted = w.bookings.filter((b) => b.shift.status !== "CANCELLED");
  const done = accepted.filter((b) => b.shift.endsAt < now);
  return {
    id: w.id,
    name: w.name,
    visaType: w.visaType,
    qualifiedRoles: w.qualifiedRoles,
    credentials: w.credentials,
    acceptedShifts: accepted.map((b) => ({ startsAt: b.shift.startsAt, endsAt: b.shift.endsAt })),
    breakStart: w.cohort?.breakStart,
    breakEnd: w.cohort?.breakEnd,
    lat: w.lat,
    lng: w.lng,
    languages: w.languages,
    skills: w.badges,
    unitsCompleted: w.unitsCompleted,
    priorShiftsHere: facilityId ? done.filter((b) => b.shift.facilityId === facilityId).length : 0,
    totalShifts: done.length,
    isFavourite: facilityId ? w.favouritedBy.some((f) => f.facilityId === facilityId) : false,
    graduatedAt: w.graduatedAt,
    culturalKnowledge: w.culturalKnowledge,
    references: w.references,
  };
}

type ShiftWithFacility = Prisma.ShiftGetPayload<{ include: { facility: true } }>;

export function toMatchShift(s: ShiftWithFacility): MatchShift {
  return {
    role: s.role,
    setting: s.setting,
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    involvesChildren: s.involvesChildren,
    lat: s.facility.lat,
    lng: s.facility.lng,
    skills: s.skills,
    language: s.language,
    facilityId: s.facilityId,
    residentLanguages: s.facility.residentLanguages,
    culturalNeeds: s.facility.culturalNeeds,
  };
}

export async function loadWorker(id: string) {
  return db.worker.findUnique({ where: { id }, include: workerInclude });
}

export async function loadAllWorkers() {
  return db.worker.findMany({ include: workerInclude, orderBy: { name: "asc" } });
}

/** Records an action. Inside a staff sign-in, the person and their IP address are attached automatically. */
export async function audit(actor: string, action: string, subject: string, detail?: Prisma.InputJsonValue) {
  let who: { staffId: string; staffName: string; ip: string | null } | null = null;
  try {
    const { getStaff, clientIp } = await import("./staff");
    const s = await getStaff();
    if (s) who = { staffId: s.id, staffName: s.name, ip: await clientIp() };
  } catch {
    // Outside a web request (scripts, tests): nobody to attach.
  }
  await db.auditEvent.create({ data: { actor, action, subject, detail, ...who } });
}
