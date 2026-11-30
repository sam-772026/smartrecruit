import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { KIND_LABELS, SLA_HOURS, queueOrder, slaState, type TaskKind } from "@/lib/ops";
import { OpsShell } from "@/components/OpsShell";
import { Card, EmptyState, Notice, PageHeader, Pill } from "@/components/ui";
import { Icon } from "@/components/icons";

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
        {sp.done && <Notice tone="green">Done: {sp.done}. The worker has been told.</Notice>}
        {sp.gone && <Notice tone="amber">That item was already dealt with.</Notice>}
        <PageHeader
          title={done ? "Done today" : "Open items"}
          subtitle={
            done
              ? "Closed in the last 24 hours"
              : `${tasks.length} waiting · ${(["CREDENTIAL", "INTERVIEW", "VIDEO"] as TaskKind[]).map((k) => `${tasks.filter((t) => t.kind === k).length} ${KIND_LABELS[k].toLowerCase()} (${SLA_HOURS[k]} h target)`).join(" · ")}`
          }
          actions={!done && overdue > 0 ? <span className="inline-flex items-center gap-1.5 rounded-full bg-bad-soft px-3 py-1 text-sm font-semibold text-bad"><Icon name="alert" size={15} />{overdue} overdue</span> : undefined}
        />
        <Card className="p-0">
          {rows.length === 0 && <EmptyState icon={done ? "inbox" : "checkCircle"} title={done ? "Nothing closed yet today" : "All clear"}>{done ? undefined : "Nothing waiting for review."}</EmptyState>}
          <ul className="divide-y divide-line">
            {rows.map((t) => {
              const state = slaState(t.dueAt, now);
              return (
                <li key={t.id}>
                  <Link href={`/ops/task/${t.id}`} className="group flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-surface">
                    <div>
                      <p className="font-medium">{t.reason}</p>
                      <p className="text-[13px] text-muted">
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
                      <Icon name="chevronRight" size={16} className="text-faint transition-transform group-hover:translate-x-0.5" />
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
