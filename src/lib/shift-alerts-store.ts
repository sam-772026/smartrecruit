import "server-only";
import { after } from "next/server";
import { db } from "./db";
import { audit, loadAllWorkers, toMatchShift, toMatchWorker } from "./data";
import { emailEnabled, sendEmails, type Email } from "./email";
import { alertKey, alertLink, alertRecipients, shiftAlertText, type AlertWorker } from "./shift-alerts";

export interface AlertRun {
  /** Workers who got a new in-app alert. */
  alerted: number;
  /** Of those, how many were also queued an email. */
  emailed: number;
}

/**
 * Alerts every cleared worker near a shift. Ordinary alerts go out when a shift is posted; urgent
 * ones when the facility broadcasts it. Safe to call twice: each worker gets one alert of each kind
 * per shift.
 */
export async function sendShiftAlerts(shiftId: string, opts: { urgent?: boolean; radiusKm?: number | null; actor: string; now?: Date }): Promise<AlertRun> {
  const now = opts.now ?? new Date();
  const urgent = !!opts.urgent;
  const kind = urgent ? "urgent" : "shift";
  const shift = await db.shift.findUnique({ where: { id: shiftId }, include: { facility: true, bookings: { select: { workerId: true } } } });
  if (!shift || shift.status !== "OPEN" || shift.startsAt <= now) return { alerted: 0, emailed: 0 };

  const dayAgo = new Date(now.getTime() - 86_400_000);
  const [workers, recent] = await Promise.all([
    loadAllWorkers(),
    db.notification.groupBy({ by: ["workerId"], where: { kind: "shift", createdAt: { gt: dayAgo } }, _count: { _all: true } }),
  ]);
  const recentBy = new Map(recent.map((r) => [r.workerId, r._count._all]));
  const alertWorkers: AlertWorker[] = workers.map((w) => ({
    ...toMatchWorker(w, shift.facilityId, now),
    shiftAlerts: w.shiftAlerts,
    alertRadiusKm: w.alertRadiusKm,
    alertsLast24h: recentBy.get(w.id) ?? 0,
  }));
  const recipients = alertRecipients(alertWorkers, { ...toMatchShift(shift), id: shift.id }, {
    urgent,
    radiusKm: opts.radiusKm,
    skip: new Set(shift.bookings.map((b) => b.workerId)),
  });
  if (!recipients.length) return { alerted: 0, emailed: 0 };

  const keys = recipients.map((r) => alertKey(kind, shift.id, r.workerId));
  const already = new Set((await db.notification.findMany({ where: { dedupeKey: { in: keys } }, select: { dedupeKey: true } })).map((n) => n.dedupeKey));
  const fresh = recipients.filter((r) => !already.has(alertKey(kind, shift.id, r.workerId)));
  const byId = new Map(workers.map((w) => [w.id, w]));
  const link = alertLink(shift.id);
  const emails: Email[] = [];
  const base = process.env.APP_URL ?? "http://localhost:3000";

  const rows = fresh.map((r) => {
    const { title, body } = shiftAlertText(
      { facilityName: shift.facility.name, suburb: shift.facility.suburb, startsAt: shift.startsAt, endsAt: shift.endsAt, hourlyRate: Number(shift.hourlyRate), km: r.km },
      urgent,
      now,
    );
    const w = byId.get(r.workerId)!;
    if (emailEnabled() && w.alertEmail && w.email) {
      emails.push({
        to: w.email,
        subject: title,
        text: `Hi ${w.name.split(" ")[0]},\n\n${body}\n\nOpen it: ${base}${link}\n\nChange how far away or turn off shift alerts: ${base}/worker/alerts\n`,
      });
    }
    return { workerId: r.workerId, kind, title, body, link, dedupeKey: alertKey(kind, shift.id, r.workerId), createdAt: now };
  });
  if (rows.length) await db.notification.createMany({ data: rows, skipDuplicates: true });
  await audit(opts.actor, urgent ? "shift.urgent_alerts" : "shift.alerts", `shift:${shift.id}`, { alerted: rows.length, emails: emails.length, radiusKm: opts.radiusKm ?? null });

  // Email after the page has responded, so the facility isn't kept waiting on a mail server.
  if (emails.length) {
    try {
      after(() => sendEmails(emails));
    } catch {
      void sendEmails(emails); // outside a request, e.g. a script
    }
  }
  return { alerted: rows.length, emailed: emails.length };
}

/** Marks a shift urgent and alerts cleared workers within `radiusKm`. Returns how many new workers were alerted. */
export async function urgentBroadcast(shiftId: string, radiusKm: number, actor: string): Promise<number> {
  const run = await sendShiftAlerts(shiftId, { urgent: true, radiusKm, actor });
  await db.shift.update({
    where: { id: shiftId },
    data: { urgent: true, broadcastAt: new Date(), broadcastKm: radiusKm, broadcastCount: { increment: run.alerted } },
  });
  return run.alerted;
}
