/**
 * Expiry alerts and refresher courses. Reminders go out at 60, 30 and 7 days before a credential
 * expires and again on the day it lapses. Each stage is sent once. Pilot delivery is in-app; SMS
 * is added with the SMS provider in milestone 5.
 */
import { CREDENTIAL_LABELS, type CredentialLike, type CredentialType } from "./compliance";

export const ALERT_STAGES = [60, 30, 7, 0] as const;
export type AlertStage = (typeof ALERT_STAGES)[number];

/** Credentials the RTO can renew with its own short courses, and how long a renewal lasts. */
export const RENEWABLE: Partial<Record<CredentialType, { course: string; months: number }>> = {
  FIRST_AID: { course: "HLTAID011 Provide first aid", months: 36 },
  CPR: { course: "HLTAID009 Provide cardiopulmonary resuscitation", months: 12 },
};

const DAY = 86_400_000;

/** Whole days until the moment of expiry, rounded up, so "expires later today" is 1 and lapsed is 0 or below. */
export function daysLeft(expiresAt: Date, now: Date): number {
  return Math.ceil((expiresAt.getTime() - now.getTime()) / DAY);
}

/** The reminder stage a credential is in now, or null if it is more than 60 days out. */
export function alertStage(expiresAt: Date, now: Date): AlertStage | null {
  const d = daysLeft(expiresAt, now);
  if (d <= 0) return 0;
  for (const s of [...ALERT_STAGES].reverse()) if (s > 0 && d <= s) return s;
  return null;
}

export interface AlertCredential extends CredentialLike {
  id: string;
  workerId: string;
}

export interface DueAlert {
  workerId: string;
  credentialId: string;
  type: CredentialType;
  stage: AlertStage;
  dedupeKey: string;
  title: string;
  body: string;
}

/**
 * Alerts to send now. Skips stages already sent, credentials that have a newer valid replacement,
 * and anything the worker has already booked a refresher for before it lapses.
 */
export function dueAlerts(
  creds: AlertCredential[],
  now: Date,
  sent: Set<string>,
  refresherBooked: (workerId: string, type: CredentialType, before: Date) => boolean = () => false,
): DueAlert[] {
  const out: DueAlert[] = [];
  for (const c of creds) {
    if (c.status !== "VERIFIED" || !c.expiresAt) continue;
    const replaced = creds.some(
      (o) => o !== c && o.workerId === c.workerId && o.type === c.type && o.status === "VERIFIED" && (!o.expiresAt || o.expiresAt > c.expiresAt!),
    );
    if (replaced) continue;
    const stage = alertStage(c.expiresAt, now);
    if (stage === null) continue;
    // Lapsed more than 30 days ago: the worker has had every reminder; it now shows as missing instead.
    if (daysLeft(c.expiresAt, now) < -30) continue;
    const dedupeKey = `expiry:${c.id}:${stage}`;
    if (sent.has(dedupeKey)) continue;
    if (stage > 0 && refresherBooked(c.workerId, c.type, c.expiresAt)) continue;
    out.push({ workerId: c.workerId, credentialId: c.id, type: c.type, stage, dedupeKey, ...alertText(c.type, c.expiresAt, now) });
  }
  return out;
}

export function alertText(type: CredentialType, expiresAt: Date, now: Date): { title: string; body: string } {
  const label = CREDENTIAL_LABELS[type];
  const d = daysLeft(expiresAt, now);
  const renew = RENEWABLE[type];
  const action = renew ? "Book a refresher with us in the app." : "Renew it and upload the new one in your wallet.";
  if (d <= 0) {
    return { title: `${label} has expired`, body: `You can't be offered shifts that need it until it's renewed. ${action}` };
  }
  const when = d === 1 ? "tomorrow" : `in ${d} days`;
  return { title: `${label} expires ${when}`, body: `Shifts that end after it expires won't be offered to you. ${action}` };
}

export interface SessionLike {
  id: string;
  credentialType: CredentialType;
  startsAt: Date;
  capacity: number;
}

export interface RefresherBookingLike {
  sessionId: string;
  workerId: string;
  status: "BOOKED" | "CANCELLED" | "ATTENDED" | "NO_SHOW";
}

/** Why a worker can't book a session, or null if they can. */
export function refresherBlocker(
  session: SessionLike,
  workerId: string,
  bookings: RefresherBookingLike[],
  sessions: SessionLike[],
  now: Date,
): string | null {
  if (!RENEWABLE[session.credentialType]) return "This course isn't offered as a refresher.";
  if (session.startsAt <= now) return "This session has already started.";
  const taken = bookings.filter((b) => b.sessionId === session.id && b.status === "BOOKED").length;
  if (taken >= session.capacity) return "This session is full.";
  const upcomingSameType = bookings.some((b) => {
    if (b.workerId !== workerId || b.status !== "BOOKED") return false;
    const s = sessions.find((x) => x.id === b.sessionId);
    return !!s && s.credentialType === session.credentialType && s.startsAt > now;
  });
  if (upcomingSameType) return "You're already booked into a session for this course.";
  return null;
}

/** The new expiry date when a worker completes a refresher. */
export function renewedExpiry(type: CredentialType, completedAt: Date): Date | null {
  const r = RENEWABLE[type];
  if (!r) return null;
  const d = new Date(completedAt);
  d.setMonth(d.getMonth() + r.months);
  return d;
}
