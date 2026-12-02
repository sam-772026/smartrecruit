import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { getStaff } from "@/lib/staff";
import { actionLabel, csvCell } from "@/lib/activity";
import { activityWhere } from "@/lib/activity-store";

export const dynamic = "force-dynamic";

/** The activity log as a spreadsheet, admins only. Up to 50,000 rows, newest first. */
export async function GET(req: Request) {
  const s = await getStaff();
  if (!s?.isAdmin) return new Response("Admins only", { status: 403 });
  const p = new URL(req.url).searchParams;
  const where = await activityWhere({ who: p.get("who") ?? undefined, show: p.get("show") ?? undefined });
  const rows = await db.auditEvent.findMany({ where, orderBy: { at: "desc" }, take: 50_000 });
  await audit(s.name, "activity.exported", "activity", { rows: rows.length });
  const lines = [
    ["Time (UTC)", "Staff member", "Actor", "Action", "Action code", "Subject", "Detail", "IP address"].join(","),
    ...rows.map((r) => [r.at.toISOString(), r.staffName, r.actor, actionLabel(r.action), r.action, r.subject, r.detail, r.ip].map(csvCell).join(",")),
  ];
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="carematch-activity-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
