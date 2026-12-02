import "server-only";
import { db } from "./db";
import { groupWhere } from "./activity";

export async function activityWhere(sp: { who?: string; show?: string }) {
  const known = (await db.auditEvent.findMany({ distinct: ["action"], select: { action: true } })).map((r) => r.action);
  const where = {
    ...groupWhere(sp.show ?? "key", known),
    ...(sp.who === "none" ? { staffId: null } : sp.who ? { staffId: sp.who } : {}),
  };
  return where;
}
