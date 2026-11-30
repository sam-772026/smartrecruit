import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { fmtDay } from "@/lib/time";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card } from "@/components/ui";
import { markAlertsRead } from "../m3-actions";

export const dynamic = "force-dynamic";

export default async function AlertsPage() {
  const s = await requireSession("worker");
  const items = await db.notification.findMany({ where: { workerId: s.id }, orderBy: { createdAt: "desc" }, take: 50 });
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <WorkerSubpage title="Alerts">
      {items.length === 0 && <Card><p className="text-sm text-zinc-600">Nothing yet. We&apos;ll tell you here before anything in your wallet expires.</p></Card>}
      <div className="space-y-2">
        {items.map((n) => (
          <Card key={n.id} className={`p-3 text-sm ${n.readAt ? "" : "border-l-4 border-l-brand-500"}`}>
            <p className="font-semibold">{n.title}</p>
            <p className="text-zinc-600">{n.body}</p>
            <p className="mt-1 flex justify-between text-xs text-zinc-400">
              <span>{fmtDay(n.createdAt)}</span>
              {n.link && <Link href={n.link} className="font-semibold text-brand-700">Open →</Link>}
            </p>
          </Card>
        ))}
      </div>
      {unread > 0 && (
        <form action={markAlertsRead}>
          <Button variant="secondary" className="w-full">Mark all as read</Button>
        </form>
      )}
      <p className="text-xs text-zinc-500">Text message alerts are coming. For now alerts show here and on your home screen.</p>
    </WorkerSubpage>
  );
}
