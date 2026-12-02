/**
 * Shift alerts and urgent fill: who gets told when a shift opens, and what the alert says.
 *
 * Pure, so it is shared by the server and tests. The rules:
 * - Only workers who pass every hard compliance check for the shift are alerted. An alert is a real
 *   "you can take this", never a teaser for a shift they would be blocked from at booking.
 * - Distance is from the worker's home suburb. Each worker picks how far they will travel; an urgent
 *   broadcast can be narrower still, never wider than what the worker chose.
 * - Workers who switched alerts off, or already passed on the shift, are never alerted.
 * - Ordinary alerts are capped per worker per day so a busy day doesn't turn into spam. Urgent
 *   alerts skip the cap: they are rare and time-critical.
 */
import { checkEligibility } from "./compliance";
import { distanceKm, type MatchShift, type MatchWorker } from "./matching";
import { fmtKm } from "./nearby";
import { fmtShift, TZ } from "./time";

/** Distances a worker can choose for their alerts, in km. */
export const ALERT_RADIUS_OPTIONS = [5, 10, 15, 25, 40] as const;
export const DEFAULT_ALERT_RADIUS_KM = 15;

/** Distances a facility can broadcast an urgent shift to, in km. */
export const URGENT_RADIUS_OPTIONS = [5, 10, 15, 25] as const;
export const DEFAULT_URGENT_RADIUS_KM = 15;

/** Ordinary shift alerts per worker in any 24 hours. */
export const DAILY_ALERT_CAP = 5;

export interface AlertWorker extends MatchWorker {
  shiftAlerts: boolean;
  alertRadiusKm: number;
  /** Ordinary shift alerts sent to this worker in the last 24 hours. */
  alertsLast24h?: number;
}

export interface AlertShift extends MatchShift {
  id: string;
}

export interface Recipient {
  workerId: string;
  km: number;
}

export interface RecipientOptions {
  urgent?: boolean;
  /** Urgent broadcasts only: the facility's own limit, in km. */
  radiusKm?: number | null;
  /** Workers who already passed on, or were offered, this shift. */
  skip?: Set<string>;
}

export function alertRecipients(workers: AlertWorker[], shift: AlertShift, opts: RecipientOptions = {}): Recipient[] {
  const out: Recipient[] = [];
  for (const w of workers) {
    if (!w.shiftAlerts) continue;
    if (opts.skip?.has(w.id)) continue;
    if (!opts.urgent && (w.alertsLast24h ?? 0) >= DAILY_ALERT_CAP) continue;
    const km = distanceKm(w, shift);
    if (km > w.alertRadiusKm) continue;
    if (opts.urgent && opts.radiusKm != null && km > opts.radiusKm) continue;
    if (checkEligibility(w, shift).length) continue;
    out.push({ workerId: w.id, km });
  }
  return out.sort((a, b) => a.km - b.km);
}

/** One alert per worker per shift per kind, so re-running a broadcast never double-sends. */
export function alertKey(kind: "shift" | "urgent", shiftId: string, workerId: string): string {
  return `${kind}:${shiftId}:${workerId}`;
}

export interface AlertTextInput {
  facilityName: string;
  suburb: string;
  startsAt: Date;
  endsAt: Date;
  hourlyRate: number;
  km: number;
}

/** "today", "tomorrow" or null, in Sydney time. */
export function relativeDay(d: Date, now: Date): "today" | "tomorrow" | null {
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: TZ });
  if (day(d) === day(now)) return "today";
  if (day(d) === day(new Date(now.getTime() + 86_400_000))) return "tomorrow";
  return null;
}

export function shiftAlertText(s: AlertTextInput, urgent: boolean, now: Date): { title: string; body: string } {
  const when = relativeDay(s.startsAt, now);
  const away = fmtKm(s.km);
  const title = urgent
    ? `Urgent: shift ${when ?? "soon"}, ${away} away`
    : `New shift ${away} away${when ? `, ${when}` : ""}`;
  const body = `${s.facilityName}, ${s.suburb}. ${fmtShift(s.startsAt, s.endsAt)}, $${s.hourlyRate.toFixed(2)}/h base. ${
    urgent ? "First to accept gets it." : "You meet every check for it. Tap to see it and accept."
  }`;
  return { title, body };
}

/** Where an alert takes the worker: their Shifts tab with this shift at the top. */
export function alertLink(shiftId: string): string {
  return `/worker?tab=shifts&focus=${encodeURIComponent(shiftId)}`;
}
