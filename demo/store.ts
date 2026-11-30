/**
 * In-browser data store for the clickable demo. Loads the seeded snapshot, moves every date forward
 * so the demo always looks current, and keeps changes in the browser only.
 */
import raw from "./data.json";
import type { MatchShift, MatchWorker } from "../src/lib/matching";
import type { CredentialLike, CredentialType, Role, Setting, VisaType } from "../src/lib/compliance";

export type Credential = CredentialLike & { id: string; number: string | null; verifiedBy: string | null; issuedAt?: Date | null; createdAt?: Date; reviewNote?: string | null; conditions?: string | null; addedBy?: string | null };
export type Badge = { id: string; skill: string; label: string; trainerName: string; verifiedAt: Date; evidence: string | null; unitCode: string | null; revokedAt: Date | null; revokedReason: string | null };
export type Worker = {
  id: string; name: string; studentId: string | null; cohortId: string | null; stage: string; suburb: string; lat: number; lng: number;
  visaType: VisaType; qualifiedRoles: Role[]; unitsCompleted: string[]; placementHours: number; languages: string[];
  interviewDone: boolean; videoIntroDone: boolean; graduatedAt: Date | null; credentials: Credential[]; badges: Badge[]; culturalKnowledge: string[];
};
export type Cohort = { id: string; course: string; intake: string; breakStart: Date | null; breakEnd: Date | null };
export type Facility = { id: string; name: string; setting: Setting; suburb: string; lat: number; lng: number; residentLanguages: string[]; culturalNeeds: string[] };
export type Reference = {
  id: string; workerId: string; facilityId: string | null; facilityName: string; supervisorName: string; supervisorEmail: string; supervisorRole: string | null;
  placementHours: number; status: "REQUESTED" | "SUBMITTED" | "DECLINED" | "EXPIRED"; requestedBy: string; linkIssuedAt: Date | null; expiresAt: Date | null;
  reliability: number | null; careQuality: number | null; teamwork: number | null; communication: number | null; wouldRehire: "YES" | "UNSURE" | "NO" | null;
  comment: string | null; submittedAt: Date | null; createdAt: Date;
};
export type Notice = { id: string; workerId: string; kind: string; title: string; body: string; dedupeKey: string | null; createdAt: Date; readAt: Date | null };
export type RefresherSession = { id: string; credentialType: CredentialType; startsAt: Date; endsAt: Date; location: string; capacity: number };
export type RefresherBooking = { id: string; sessionId: string; workerId: string; status: "BOOKED" | "CANCELLED" | "ATTENDED" | "NO_SHOW"; createdAt: Date };
export type Shift = {
  id: string; facilityId: string; role: Role; setting: Setting; startsAt: Date; endsAt: Date; skills: string[]; involvesChildren: boolean;
  language: string | null; hourlyRate: number; notes: string | null; status: "OPEN" | "OFFERED" | "BOOKED" | "CANCELLED"; createdAt?: Date;
};
export type Booking = { id: string; shiftId: string; workerId: string; status: "OFFERED" | "ACCEPTED" | "DECLINED" | "CANCELLED"; matchScore: number; reasons: string[]; respondedAt?: Date | null };
export type Interview = { id: string; workerId: string; role: string; status: string; answers: { questionId: string; answer: string; clipId?: string }[]; result: unknown; band: string | null; reviewReason?: string | null; reviewNote?: string | null; reviewedBy?: string | null };
export type Video = { id: string; workerId: string; promptKey: string; promptText: string; transcript: string | null; result: unknown; status: string };

export type Course = import("../src/lib/upskill").CourseLike & { active: boolean };
export type CourseEnrolment = { id: string; courseId: string; workerId: string; status: "ENROLLED" | "REQUESTED" | "COMPLETED" | "CANCELLED"; priceCents: number; tier: number; createdAt: Date };
export type UpskillSettingsRow = import("../src/lib/upskill").Settings & { id: string };

export type ReviewTask = {
  id: string; kind: "CREDENTIAL" | "INTERVIEW" | "VIDEO"; subjectId: string; workerId: string; reason: string; status: "OPEN" | "DONE";
  createdAt: Date; dueAt: Date; claimedBy: string | null; claimedAt: Date | null; outcome: string | null; note: string | null; closedBy: string | null; closedAt: Date | null;
};

export interface Db {
  cohorts: Cohort[]; workers: Worker[]; facilities: Facility[]; shifts: Shift[]; bookings: Booking[];
  favourites: { facilityId: string; workerId: string }[]; interviews: Interview[]; videos: Video[];
  references: Reference[]; notifications: Notice[]; refresherSessions: RefresherSession[]; refresherBookings: RefresherBooking[];
  reviewTasks: ReviewTask[];
  courses: Course[]; courseEnrolments: CourseEnrolment[]; upskillSettings: UpskillSettingsRow[];
}

const DATE_KEYS = new Set(["startsAt", "endsAt", "expiresAt", "issuedAt", "verifiedAt", "graduatedAt", "breakStart", "breakEnd", "createdAt", "completedAt", "respondedAt", "consentAt", "deleteAfter", "submittedAt", "linkIssuedAt", "shareConsentAt", "revokedAt", "readAt", "dueAt", "claimedAt", "closedAt", "reviewedAt"]);

/** Whole days between the snapshot and today, so Sydney wall-clock times stay the same. */
function dayShift(seededAt: string): number {
  return Math.round((Date.now() - new Date(seededAt).getTime()) / 86_400_000) * 86_400_000;
}

function revive(obj: unknown, delta: number): unknown {
  if (Array.isArray(obj)) return obj.map((x) => revive(x, delta));
  if (obj && typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = DATE_KEYS.has(k) && typeof v === "string" ? new Date(new Date(v).getTime() + delta) : revive(v, delta);
    }
    return out;
  }
  return obj;
}

export function freshDb(): Db {
  const delta = dayShift(raw.seededAt);
  return revive({ ...raw, seededAt: undefined }, delta) as unknown as Db;
}

const KEY = "carematch-demo-v4";

export function loadDb(): Db {
  try {
    const s = localStorage.getItem(KEY);
    if (s) {
      const parsed = JSON.parse(s);
      return revive(parsed, 0) as Db;
    }
  } catch {
    /* private mode or blocked storage: start fresh */
  }
  return freshDb();
}

export function saveDb(db: Db) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* ignore */
  }
}

export function clearDb() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export const uid = () => Math.random().toString(36).slice(2, 12);

export function toMatchWorker(db: Db, w: Worker, facilityId: string | null, now = new Date()): MatchWorker {
  const cohort = db.cohorts.find((c) => c.id === w.cohortId);
  const accepted = db.bookings
    .filter((b) => b.workerId === w.id && b.status === "ACCEPTED")
    .map((b) => db.shifts.find((s) => s.id === b.shiftId)!)
    .filter((s) => s && s.status !== "CANCELLED");
  const done = accepted.filter((s) => s.endsAt < now);
  return {
    id: w.id, name: w.name, visaType: w.visaType, qualifiedRoles: w.qualifiedRoles, credentials: w.credentials,
    acceptedShifts: accepted.map((s) => ({ startsAt: s.startsAt, endsAt: s.endsAt })),
    breakStart: cohort?.breakStart, breakEnd: cohort?.breakEnd, lat: w.lat, lng: w.lng, languages: w.languages,
    skills: w.badges.filter((b) => !b.revokedAt), unitsCompleted: w.unitsCompleted, culturalKnowledge: w.culturalKnowledge,
    references: db.references.filter((r) => r.workerId === w.id && r.status === "SUBMITTED"),
    priorShiftsHere: facilityId ? done.filter((s) => s.facilityId === facilityId).length : 0,
    totalShifts: done.length,
    isFavourite: facilityId ? db.favourites.some((f) => f.facilityId === facilityId && f.workerId === w.id) : false,
    graduatedAt: w.graduatedAt,
  };
}

export function toMatchShift(db: Db, s: Shift): MatchShift {
  const f = db.facilities.find((x) => x.id === s.facilityId)!;
  return { role: s.role, setting: s.setting, startsAt: s.startsAt, endsAt: s.endsAt, involvesChildren: s.involvesChildren, lat: f.lat, lng: f.lng, skills: s.skills, language: s.language,
    facilityId: s.facilityId, residentLanguages: f.residentLanguages, culturalNeeds: f.culturalNeeds };
}
