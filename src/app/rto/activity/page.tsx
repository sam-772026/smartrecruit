import Link from "next/link";
import { requireAdmin } from "@/lib/staff";
import { db } from "@/lib/db";
import { RtoShell } from "@/components/RtoShell";
import { Card, EmptyState, TableWrap, buttonClass, fieldClass, tdClass, thClass } from "@/components/ui";
import { ACTION_GROUPS, actionLabel } from "@/lib/activity";
import { activityWhere } from "@/lib/activity-store";

export const dynamic = "force-dynamic";
const PAGE = 100;

const detailText = (d: unknown, k: string) => (d && typeof d === "object" && k in d ? String((d as Record<string, unknown>)[k] ?? "") : "");
const when = (d: Date) => d.toLocaleString("en-AU", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" });

/** Names for subjects like candidate:abc, so the log reads as sentences. Deleted ones keep their id. */
async function subjectNames(subjects: string[]) {
  const ids = (prefix: string) => subjects.filter((s) => s.startsWith(prefix + ":")).map((s) => s.slice(prefix.length + 1));
  const [cands, roles, staff, clips, workers] = await Promise.all([
    db.roleCandidate.findMany({ where: { id: { in: ids("candidate") } }, select: { id: true, name: true, roleId: true } }),
    db.hiringRole.findMany({ where: { id: { in: ids("role") } }, select: { id: true, title: true } }),
    db.staffUser.findMany({ where: { id: { in: ids("staff") } }, select: { id: true, name: true } }),
    db.roleAnswerClip.findMany({ where: { id: { in: ids("roleclip") } }, select: { id: true, candidate: { select: { id: true, name: true, roleId: true } } } }),
    db.worker.findMany({ where: { id: { in: ids("worker") } }, select: { id: true, name: true } }),
  ]);
  const m = new Map<string, { text: string; href?: string }>();
  for (const c of cands) m.set(`candidate:${c.id}`, { text: c.name, href: `/rto/hiring/${c.roleId}/c/${c.id}` });
  for (const r of roles) m.set(`role:${r.id}`, { text: r.title, href: `/rto/hiring/${r.id}` });
  for (const s of staff) m.set(`staff:${s.id}`, { text: s.name });
  for (const w of workers) m.set(`worker:${w.id}`, { text: w.name });
  for (const c of clips) m.set(`roleclip:${c.id}`, { text: `${c.candidate.name}'s recording`, href: `/rto/hiring/${c.candidate.roleId}/c/${c.candidate.id}` });
  return m;
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ who?: string; show?: string; page?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const page = Math.max(0, Number(sp.page) || 0);
  const where = await activityWhere(sp);
  const [events, total, staff] = await Promise.all([
    db.auditEvent.findMany({ where, orderBy: { at: "desc" }, take: PAGE, skip: page * PAGE }),
    db.auditEvent.count({ where }),
    db.staffUser.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const names = await subjectNames([...new Set(events.map((e) => e.subject))]);
  const qs = (extra: Record<string, string>) => "?" + new URLSearchParams({ ...(sp.who ? { who: sp.who } : {}), ...(sp.show ? { show: sp.show } : {}), ...extra });

  return (
    <RtoShell>
      <h1 className="mb-1 text-[22px] font-semibold tracking-tight">Activity log</h1>
      <p className="mb-5 text-sm text-muted">Who did what, newest first. Entries can&apos;t be edited or removed from here. Times are Sydney time.</p>

      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium">
          Person
          <select name="who" defaultValue={sp.who ?? ""} className={`${fieldClass} min-w-44`}>
            <option value="">Everyone</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="none">Candidates and system</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          Show
          <select name="show" defaultValue={sp.show ?? "key"} className={`${fieldClass} min-w-52`}>
            {ACTION_GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </label>
        <button className={buttonClass("secondary")}>Filter</button>
        <a href={`/api/rto/activity.csv${qs({})}`} className={buttonClass("ghost")}>Download CSV</a>
      </form>

      <Card className="overflow-hidden">
        {events.length === 0 ? (
          <EmptyState title="Nothing logged yet for this filter." />
        ) : (
          <TableWrap>
            <table className="w-full text-sm">
              <thead><tr><th className={thClass}>When</th><th className={thClass}>Who</th><th className={thClass}>What</th><th className={thClass}>About</th></tr></thead>
              <tbody>
                {events.map((e) => {
                  const subj = names.get(e.subject);
                  const decision = e.action === "hiring.candidate.decided" && e.detail && typeof e.detail === "object" && "decision" in e.detail ? String((e.detail as { decision: unknown }).decision ?? "cleared") : null;
                  return (
                    <tr key={e.id}>
                      <td className={`${tdClass} whitespace-nowrap text-muted`}>{when(e.at)}</td>
                      <td className={tdClass}>{e.staffName ?? <span className="text-muted">{e.actor.startsWith("candidate:") ? "Candidate" : e.actor === "system" ? "System" : e.action === "staff.sign-in-failed" ? `Someone (${detailText(e.detail, "email") || "no email"})` : e.actor}</span>}</td>
                      <td className={tdClass}>
                        {actionLabel(e.action)}
                        {decision && <span className="text-muted"> ({decision === "NEXT_ROUND" ? "next round" : decision === "NOT_PROGRESSING" ? "not progressing" : "cleared"})</span>}
                      </td>
                      <td className={tdClass}>
                        {subj?.href ? <Link href={subj.href} className="text-accent-ink hover:underline">{subj.text}</Link> : <span className={subj ? "" : "text-muted"}>{subj?.text ?? (e.subject.startsWith("candidate:") ? "Deleted candidate" : detailText(e.detail, "name") || (e.subject === "unknown" ? "Unknown account" : e.subject))}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
      <div className="mt-4 flex items-center justify-between text-sm text-muted">
        <span>{total} {total === 1 ? "entry" : "entries"}</span>
        <span className="space-x-4">
          {page > 0 && <Link href={qs({ page: String(page - 1) })} className="text-accent-ink">Newer</Link>}
          {(page + 1) * PAGE < total && <Link href={qs({ page: String(page + 1) })} className="text-accent-ink">Older</Link>}
        </span>
      </div>
    </RtoShell>
  );
}
