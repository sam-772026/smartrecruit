import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { RATING_LABELS, REHIRE_LABELS, SCALE, linkState, type RatingKey } from "@/lib/references";
import { referenceUrl } from "@/lib/reference-store";
import { fmtDay } from "@/lib/time";
import { RtoShell } from "@/components/RtoShell";
import { Button, Card, Pill, SectionTitle, PageHeader } from "@/components/ui";
import { rtoIssueLink, rtoRequestReference } from "../actions";
import { Flash, field } from "../_parts";

export const dynamic = "force-dynamic";

const TONE = { unsent: "amber", open: "blue", used: "green", expired: "grey" } as const;
const LABEL = { unsent: "Needs a link", open: "Waiting for supervisor", used: "Received", expired: "Link expired" } as const;

export default async function ReferencesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const sp = await searchParams;
  const now = new Date();
  const [refs, workers, facilities] = await Promise.all([
    db.placementReference.findMany({ include: { worker: { select: { name: true, studentId: true } } }, orderBy: { createdAt: "desc" } }),
    db.worker.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, studentId: true, placementHours: true } }),
    db.facility.findMany({ orderBy: { name: "asc" } }),
  ]);
  const order = { unsent: 0, expired: 1, open: 2, used: 3 };
  const rows = refs.map((r) => ({ r, state: linkState(r, now) })).sort((a, b) => order[a.state] - order[b.state]);

  return (
    <RtoShell>
      <PageHeader title="References" subtitle="Send placement supervisors a link to rate a student. Only RTO staff can issue links." />
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          {sp.token && (
            <Card className="border-ok/25 bg-ok-soft text-sm">
              <p className="font-semibold">Copy this link into an email to the supervisor</p>
              <p className="mt-2 break-all rounded bg-raised p-2 font-mono text-xs">{referenceUrl(sp.token)}</p>
              <p className="mt-2 text-xs text-ink">It works once and expires in 21 days. It isn&apos;t stored, so it won&apos;t be shown again; issue a new one if it&apos;s lost. Automatic emails come with milestone 5.</p>
            </Card>
          )}
          {sp.error && <Flash tone="red">{sp.error}</Flash>}
          <Card>
            <SectionTitle>Request a reference</SectionTitle>
            <form action={rtoRequestReference} className="space-y-3 text-sm">
              <label className="block">
                Student
                <select name="workerId" required defaultValue="" className={field}>
                  <option value="" disabled>Choose…</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>{w.name} ({w.studentId}, {w.placementHours} h)</option>
                  ))}
                </select>
              </label>
              <label className="block">
                Placement site
                <select name="facilityId" defaultValue="" className={field}>
                  <option value="">Not a partner facility (type below)</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </label>
              <input name="facilityName" placeholder="Site name, if not listed" className={field} />
              <div className="grid grid-cols-2 gap-2">
                <input name="supervisorName" required placeholder="Supervisor name" className={field} />
                <input name="supervisorEmail" type="email" required placeholder="Work email" className={field} />
              </div>
              <label className="block">
                Placement hours
                <input name="placementHours" type="number" min={1} defaultValue={120} className={field} />
              </label>
              <Button className="w-full">Create link</Button>
            </form>
          </Card>
        </div>

        <Card className="p-0 lg:col-span-3">
          <div className="border-b border-line px-4 py-3">
            <h2 className="font-semibold">Placement references</h2>
            <p className="text-xs text-muted">Students can ask from the app; you check the supervisor&apos;s details and issue the link, so a student can never fill in their own.</p>
          </div>
          <ul className="divide-y divide-line">
            {rows.map(({ r, state }) => (
              <li key={r.id} className={`px-4 py-3 text-sm ${sp.for === r.id ? "bg-ok-soft" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{r.worker.name} <span className="text-muted">· {r.facilityName}</span></p>
                    <p className="text-xs text-muted">
                      {r.supervisorName} ({r.supervisorEmail}) · {r.placementHours} h · asked by {r.requestedBy.startsWith("worker") ? "student" : "RTO"} {fmtDay(r.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Pill tone={TONE[state]}>{LABEL[state]}</Pill>
                    {(state === "unsent" || state === "expired" || state === "open") && r.status === "REQUESTED" && (
                      <form action={rtoIssueLink}>
                        <input type="hidden" name="referenceId" value={r.id} />
                        <Button variant={state === "open" ? "ghost" : "primary"} className="px-2 py-1 text-xs">{state === "unsent" ? "Issue link" : "New link"}</Button>
                      </form>
                    )}
                  </div>
                </div>
                {r.status === "SUBMITTED" && (
                  <div className="mt-2 rounded-control bg-surface p-2 text-xs">
                    <p className="font-semibold">{REHIRE_LABELS[r.wouldRehire!]} · {r.supervisorRole}</p>
                    <p className="mt-1 flex flex-wrap gap-x-3">
                      {(Object.keys(RATING_LABELS) as RatingKey[]).map((k) => (
                        <span key={k}>{RATING_LABELS[k]}: <b>{SCALE[r[k] ?? 0]}</b></span>
                      ))}
                    </p>
                    {r.comment && <p className="mt-1 text-muted">&ldquo;{r.comment}&rdquo;</p>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </RtoShell>
  );
}
