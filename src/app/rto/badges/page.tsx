import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { SKILL_LABELS } from "@/lib/matching";
import { MIN_EVIDENCE_CHARS, unitForSkill } from "@/lib/badges";
import { fmtDay } from "@/lib/time";
import { RtoShell } from "@/components/RtoShell";
import { Button, Card, Pill, SectionTitle, textareaClass, PageHeader } from "@/components/ui";
import { awardBadge, revokeBadge } from "../actions";
import { Flash, field } from "../_parts";

export const dynamic = "force-dynamic";

export default async function BadgesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const sp = await searchParams;
  const [workers, badges] = await Promise.all([
    db.worker.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, studentId: true, unitsCompleted: true } }),
    db.badge.findMany({ include: { worker: { select: { name: true } } }, orderBy: { verifiedAt: "desc" } }),
  ]);
  const active = badges.filter((b) => !b.revokedAt);
  const withdrawn = badges.filter((b) => b.revokedAt);

  return (
    <RtoShell>
      <PageHeader title="Skill sign-offs" subtitle="Practical skills your trainers have verified. Facilities see these on shortlists." />
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          {sp.awarded && <Flash tone="green">Badge awarded: {sp.awarded}. The student has been told.</Flash>}
          {sp.revoked && <Flash tone="green">{sp.revoked} badge withdrawn. It no longer counts in matching.</Flash>}
          {sp.error && <Flash tone="red">{sp.error}</Flash>}
          <Card>
            <SectionTitle>Sign off a practical skill</SectionTitle>
            <form action={awardBadge} className="space-y-3 text-sm">
              <label className="block">
                Student
                <select name="workerId" required defaultValue={sp.workerId ?? ""} className={field}>
                  <option value="" disabled>Choose…</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>{w.name} ({w.studentId})</option>
                  ))}
                </select>
              </label>
              <label className="block">
                Skill
                <select name="skill" required defaultValue="" className={field}>
                  <option value="" disabled>Choose…</option>
                  {Object.entries(SKILL_LABELS).map(([k, l]) => (
                    <option key={k} value={k}>{l}{unitForSkill(k) ? ` (${unitForSkill(k)})` : ""}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                Trainer
                <input name="trainerName" required placeholder="Your full name" className={field} />
              </label>
              <label className="block">
                How you assessed it
                <textarea name="evidence" required minLength={MIN_EVIDENCE_CHARS} rows={3} placeholder="e.g. Observed a two-person hoist transfer in the simulation lab, then on placement at Banksia Gardens." className={textareaClass} />
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" name="observed" className="mt-0.5 size-4" />
                <span>I watched this student perform the skill safely and to the standard of the unit.</span>
              </label>
              <Button className="w-full">Award badge</Button>
              <p className="text-xs text-muted">Badges count fully in matching. A completed unit on its own counts most of the way.</p>
            </form>
          </Card>
        </div>

        <Card className="p-0 lg:col-span-3">
          <div className="border-b border-line px-4 py-3">
            <h2 className="font-semibold">Badges in use ({active.length})</h2>
          </div>
          <ul className="divide-y divide-line">
            {active.map((b) => (
              <li key={b.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{b.worker.name} · {b.label}</p>
                  <p className="text-xs text-muted">{b.trainerName}, {fmtDay(b.verifiedAt)}{b.unitCode ? ` · ${b.unitCode}` : ""}</p>
                  {b.evidence && <p className="text-xs text-muted">{b.evidence}</p>}
                </div>
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted">Withdraw</summary>
                  <form action={revokeBadge} className="mt-2 flex gap-2">
                    <input type="hidden" name="badgeId" value={b.id} />
                    <input name="reason" placeholder="Reason" className="rounded border border-line-strong px-2 py-1" />
                    <Button variant="secondary" className="px-2 py-1 text-xs">Withdraw</Button>
                  </form>
                </details>
              </li>
            ))}
          </ul>
          {withdrawn.length > 0 && (
            <div className="border-t border-line px-4 py-3 text-xs text-muted">
              <p className="mb-1 font-semibold">Withdrawn</p>
              {withdrawn.map((b) => (
                <p key={b.id}>
                  {b.worker.name} · {b.label} <Pill tone="grey">{b.revokedReason}</Pill>
                </p>
              ))}
            </div>
          )}
        </Card>
      </div>
    </RtoShell>
  );
}
