import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { linkState } from "@/lib/references";
import { fmtDay } from "@/lib/time";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, Pill, SectionTitle } from "@/components/ui";
import { requestReference } from "../m3-actions";

export const dynamic = "force-dynamic";

const field = "mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm";

export default async function ReferencePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("worker");
  const sp = await searchParams;
  const w = await db.worker.findUnique({ where: { id: s.id }, include: { references: { orderBy: { createdAt: "desc" } } } });
  if (!w) redirect("/");
  const facilities = await db.facility.findMany({ orderBy: { name: "asc" } });
  const now = new Date();
  const STATE = {
    unsent: ["Being sent by the RTO", "blue"],
    open: ["Waiting for your supervisor", "blue"],
    used: ["Received", "green"],
    expired: ["Link expired, ask the RTO to resend", "amber"],
  } as const;

  return (
    <WorkerSubpage title="Placement reference">
      {sp.sent && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Request sent. The RTO will check the details and send your supervisor a secure link.</p>}
      {sp.error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">{sp.error}</p>}

      {w.references.length > 0 && (
        <>
          <SectionTitle>Your references</SectionTitle>
          <div className="space-y-2">
            {w.references.map((r) => {
              const [label, tone] = STATE[linkState(r, now)];
              return (
                <Card key={r.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <div>
                    <p className="font-medium">{r.facilityName}</p>
                    <p className="text-xs text-zinc-500">
                      {r.supervisorName} · {r.placementHours} h{r.submittedAt ? ` · ${fmtDay(r.submittedAt)}` : ""}
                    </p>
                  </div>
                  <Pill tone={tone}>{label}</Pill>
                </Card>
              );
            })}
          </div>
          <p className="text-xs text-zinc-500">References are confidential between your supervisor, the RTO and facilities you&apos;re matched with.</p>
        </>
      )}

      <SectionTitle>Ask your placement supervisor</SectionTitle>
      <form action={requestReference}>
        <Card className="space-y-3 text-sm">
          <label className="block">
            Where you did your placement
            <select name="facilityId" className={field} defaultValue="">
              <option value="">Somewhere else (type below)</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            Name of the place, if not listed
            <input name="facilityName" className={field} placeholder="e.g. Wattle Grove Nursing Home" />
          </label>
          <label className="block">
            Supervisor&apos;s name
            <input name="supervisorName" required className={field} />
          </label>
          <label className="block">
            Supervisor&apos;s work email
            <input name="supervisorEmail" type="email" required className={field} />
          </label>
          <label className="block">
            Placement hours
            <input name="placementHours" type="number" min={1} max={1000} defaultValue={w.placementHours || 120} className={field} />
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="consent" className="mt-0.5 size-4 accent-brand-600" />
            <span>I agree that my supervisor&apos;s reference can be shown to facilities I&apos;m matched with.</span>
          </label>
          <Button className="w-full py-3">Send request</Button>
        </Card>
      </form>
    </WorkerSubpage>
  );
}
