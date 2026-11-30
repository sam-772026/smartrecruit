/**
 * Runs the expiry reminder sweep: finds credentials in a reminder stage and writes one in-app
 * notification per stage. Safe to run as often as you like; each stage is only sent once.
 * Called by the scheduled route (/api/cron/expiry-alerts), the RTO console and the seed.
 */
import type { PrismaClient } from "@prisma/client";
import { dueAlerts } from "./alerts";

export async function runExpiryAlerts(db: PrismaClient, now = new Date()): Promise<number> {
  const horizon = new Date(now.getTime() + 61 * 86_400_000);
  const creds = await db.credential.findMany({ where: { status: "VERIFIED", expiresAt: { not: null, lte: horizon } } });
  if (!creds.length) return 0;
  const workerIds = [...new Set(creds.map((c) => c.workerId))];
  const [all, sent, booked] = await Promise.all([
    db.credential.findMany({ where: { workerId: { in: workerIds }, status: "VERIFIED" } }),
    db.notification.findMany({ where: { workerId: { in: workerIds }, dedupeKey: { startsWith: "expiry:" } }, select: { dedupeKey: true } }),
    db.refresherBooking.findMany({ where: { workerId: { in: workerIds }, status: "BOOKED", session: { startsAt: { gt: now } } }, include: { session: true } }),
  ]);
  const alerts = dueAlerts(all, now, new Set(sent.map((s) => s.dedupeKey!)), (workerId, type, before) =>
    booked.some((b) => b.workerId === workerId && b.session.credentialType === type && b.session.startsAt < before),
  );
  for (const a of alerts) {
    await db.notification.upsert({
      where: { dedupeKey: a.dedupeKey },
      create: { workerId: a.workerId, kind: "expiry", title: a.title, body: a.body, link: "/worker?tab=wallet", dedupeKey: a.dedupeKey, createdAt: now },
      update: {},
    });
  }
  return alerts.length;
}
