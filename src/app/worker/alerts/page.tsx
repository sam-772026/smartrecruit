import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { fmtDay, fmtTime } from "@/lib/time";
import { emailEnabled } from "@/lib/email";
import { ALERT_RADIUS_OPTIONS } from "@/lib/shift-alerts";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, Notice, Pill, SectionTitle, fieldClass } from "@/components/ui";
import { markAlertsRead } from "../m3-actions";
import { saveAlertSettings } from "../../shift-alert-actions";

export const dynamic = "force-dynamic";

/** Shift id from a shift alert's dedupe key ("shift:<id>:<worker>" or "urgent:<id>:<worker>"). */
const shiftIdOf = (key: string | null) => (key && /^(shift|urgent):/.test(key) ? key.split(":")[1] : null);

export default async function AlertsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("worker");
  const sp = await searchParams;
  const [items, worker] = await Promise.all([
    db.notification.findMany({ where: { workerId: s.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.worker.findUniqueOrThrow({ where: { id: s.id }, select: { shiftAlerts: true, alertRadiusKm: true, alertEmail: true, email: true, suburb: true } }),
  ]);
  const unread = items.filter((n) => !n.readAt).length;
  // Shift alerts whose shift is no longer open show as filled, so nobody chases a shift that's gone.
  const shiftIds = [...new Set(items.map((n) => shiftIdOf(n.dedupeKey)).filter((x): x is string => !!x))];
  const shifts = shiftIds.length
    ? await db.shift.findMany({ where: { id: { in: shiftIds } }, select: { id: true, status: true, startsAt: true, bookings: { where: { workerId: s.id, status: "ACCEPTED" }, select: { id: true } } } })
    : [];
  const shiftBy = new Map(shifts.map((x) => [x.id, x]));
  const now = new Date();
  const email = emailEnabled();

  return (
    <WorkerSubpage title="Alerts">
      {sp.saved && <Notice tone="green">Alert settings saved.</Notice>}
      {items.length === 0 && <Card><p className="text-sm text-muted">Nothing yet. We&apos;ll tell you here when a shift you can take opens nearby, and before anything in your wallet expires.</p></Card>}
      <div className="space-y-2">
        {items.map((n) => {
          const sh = shiftBy.get(shiftIdOf(n.dedupeKey) ?? "");
          const mine = !!sh?.bookings.length;
          const gone = !!sh && !mine && (sh.status !== "OPEN" || sh.startsAt <= now);
          return (
            <Card key={n.id} className={`p-3 text-sm ${n.readAt || gone ? "" : n.kind === "urgent" ? "border-l-4 border-l-bad" : "border-l-4 border-l-brand-500"}`}>
              <p className="flex items-start justify-between gap-2 font-semibold">
                <span className={gone ? "text-muted" : ""}>{n.title}</span>
                {mine ? <Pill tone="green">You&apos;re booked</Pill> : gone ? <Pill>Filled</Pill> : null}
              </p>
              <p className="text-muted">{n.body}</p>
              <p className="mt-1 flex justify-between text-xs text-faint">
                <span>{fmtDay(n.createdAt)}, {fmtTime(n.createdAt)}</span>
                {n.link && !gone && <Link href={n.link} className="font-semibold text-accent-ink">Open →</Link>}
              </p>
            </Card>
          );
        })}
      </div>
      {unread > 0 && (
        <form action={markAlertsRead}>
          <Button variant="secondary" className="w-full">Mark all as read</Button>
        </form>
      )}

      <section>
        <SectionTitle>Shift alerts</SectionTitle>
        <Card>
          <form action={saveAlertSettings} className="space-y-4">
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="shiftAlerts" defaultChecked={worker.shiftAlerts} className="mt-0.5 size-4" />
              <span>
                <span className="block font-medium">Tell me when a shift I can take opens nearby</span>
                <span className="block text-[13px] text-muted">Only shifts you meet every check for. Up to 5 a day, plus any urgent ones.</span>
              </span>
            </label>
            <label className="block text-sm font-medium">
              How far from {worker.suburb || "home"}
              <select name="radius" defaultValue={String(worker.alertRadiusKm)} className={fieldClass}>
                {ALERT_RADIUS_OPTIONS.map((km) => <option key={km} value={km}>Within {km} km</option>)}
              </select>
            </label>
            {email ? (
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" name="alertEmail" defaultChecked={worker.alertEmail} className="mt-0.5 size-4" />
                <span>
                  <span className="block font-medium">Also email me</span>
                  <span className="block text-[13px] text-muted">To {worker.email}</span>
                </span>
              </label>
            ) : (
              <input type="hidden" name="alertEmail" value={worker.alertEmail ? "on" : ""} />
            )}
            <Button type="submit" variant="secondary" className="w-full">Save</Button>
          </form>
        </Card>
      </section>
      <p className="text-xs text-muted">{email ? "Alerts show here, on your home screen and by email." : "Alerts show here and on your home screen."} Text message alerts are coming.</p>
    </WorkerSubpage>
  );
}
