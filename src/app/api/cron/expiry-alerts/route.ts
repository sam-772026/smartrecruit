import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { runExpiryAlerts } from "@/lib/alerts-job";

/**
 * Daily expiry reminder sweep. In production an EventBridge schedule calls this once a day with
 * `Authorization: Bearer $CRON_SECRET`. Safe to call repeatedly: each reminder is sent once.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return new Response("Unauthorised", { status: 401 });
  }
  const sent = await runExpiryAlerts(db);
  return Response.json({ sent });
}
