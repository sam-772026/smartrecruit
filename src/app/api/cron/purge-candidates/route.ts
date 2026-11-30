import { timingSafeEqual } from "node:crypto";
import { purgeExpiredCandidates } from "@/lib/hiring/store";

/**
 * Daily retention sweep for job candidates: deletes answers, recordings and scores once a role's
 * retention period has passed. Called by a schedule with `Authorization: Bearer $CRON_SECRET`.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return new Response("Unauthorised", { status: 401 });
  }
  return Response.json({ deleted: await purgeExpiredCandidates() });
}
