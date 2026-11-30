import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { KIND_LABELS, SLA_HOURS, queueOrder, slaState, type TaskKind } from "@/lib/ops";
import { OpsShell } from "@/components/OpsShell";
import { Card, Pill } from "@/components/ui";

export const dynamic = "force-dynamic";

const fmtAge = (ms: number) => {
  const h = Math.abs(ms) / 3_600_000;
  return h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`;
};

export default async function OpsQueue({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("ops");
  const sp = await searchParams;
  const now = new Date();
  const done = sp.view === "done";
  const tasks = await db.reviewTask.findMany({
    where: done ? { status: "DONE", closedAt: { gte: new Date(now.getTime() - 86_400_000) } } : { status: "OPEN" },
    include: { worker: { select: { name: true, studentId: true } } },
    orderBy: done ? { closedAt: "desc" } : { dueAt: "asc" },
  });
  const rows = done ? tasks : queueOrder(tasks as (typeof tasks[number] & { kind: TaskKind })[], s.id);
  const overdue = tasks.filter((t) => t.status === "OPEN" && t.dueAt < now).length;

  return (
    <OpsShell who={s.id}>
      <div className="space-y-4">
        {sp.done && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Done: {sp.done}. The worker has been told.</div>}
        {sp.gone && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">That item was already dealt with.</div>}
        {!done && (
          <div className="grid gap-4 sm:grid-cols-4">
            {(["CREDENTIAL", "INTERVIEW", "VIDEO"] as TaskKind[]).map((k) => (
              <Card key={k}>
                <p className="text-sm text-zinc-500">{KIND_LABELS[k]}</p>
                <p className="text-2xl font-bold">{tasks.filter((t) => t.kind === k).length}</p>
                <p className="text-xs text-zinc-400">Target: within {SLA_HOURS[k]} h</p>
              </Card>
            ))}
            <Card className={overdue ? "border-rose-200 bg-rose-50" : ""}>
              <p className="text-sm text-zinc-500">Overdue</p>
              <p className="text-2xl font-bold">{overdue}</p>
            </Card>
          </div>
        )}
        <Card className="p-0">
          <div className="border-b border-black/5 px-4 py-3">
            <h1 className="font-semibold">{done ? "Closed in the last 24 hours" : "Open items"}</h1>
          </div>
          {rows.length === 0 && <p className="px-4 py-6 text-sm text-zinc-500">{done ? "Nothing closed yet today." : "All clear. Nothing waiting for review."}</p>}
          <ul className="divide-y divide-black/5">
            {rows.map((t) => {
              const state = slaState(t.dueAt, now);
              return (
                <li key={t.id}>
                  <Link href={`/ops/task/${t.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-zinc-50">
                    <div>
                      <p className="font-medium">{t.reason}</p>
                      <p className="text-xs text-zinc-500">
                        {t.worker.name} ({t.worker.studentId}) · {KIND_LABELS[t.kind as TaskKind]} · waiting {fmtAge(now.getTime() - t.createdAt.getTime())}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {t.claimedBy && t.status === "OPEN" && <Pill tone={t.claimedBy === s.id ? "blue" : "grey"}>{t.claimedBy === s.id ? "Yours" : t.claimedBy}</Pill>}
                      {done ? (
                        <Pill tone="green">{t.outcome}</Pill>
                      ) : (
                        <Pill tone={state === "overdue" ? "red" : state === "due-soon" ? "amber" : "grey"}>
                          {state === "overdue" ? `Overdue by ${fmtAge(now.getTime() - t.dueAt.getTime())}` : `Due in ${fmtAge(t.dueAt.getTime() - now.getTime())}`}
                        </Pill>
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </OpsShell>
  );
}
