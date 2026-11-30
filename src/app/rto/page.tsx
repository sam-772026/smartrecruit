import { db } from "@/lib/db";
import { loadAllWorkers, toMatchWorker } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS, expiringSoon, readiness } from "@/lib/compliance";
import { daysUntil } from "@/lib/time";
import { StaffShell } from "@/components/StaffShell";
import { Card, Pill, Progress, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

const STAGES = [
  ["ENROLLED", "Enrolled"],
  ["PLACEMENT", "On placement"],
  ["JOB_READY", "Job ready"],
  ["ACTIVE", "Active on platform"],
  ["EMPLOYED", "Employed"],
] as const;

export default async function RtoConsole() {
  await requireSession("rto");
  const now = new Date();
  const workers = await loadAllWorkers();
  const [facilities, shifts30] = await Promise.all([
    db.facility.findMany({ include: { _count: { select: { shifts: true } } } }),
    db.shift.findMany({ where: { startsAt: { gt: new Date(now.getTime() - 30 * 86_400_000) } }, select: { status: true, startsAt: true, facilityId: true } }),
  ]);

  const rows = workers.map((w) => {
    const mw = toMatchWorker(w, null, now);
    const items = readiness({ ...mw, interviewDone: w.interviewDone, videoIntroDone: w.videoIntroDone, placementHours: w.placementHours }, now);
    const done = items.filter((i) => i.done).length;
    const worked = mw.totalShifts;
    return { w, items, done, worked, expiring: expiringSoon(w.credentials, now) };
  });

  const byStage = Object.fromEntries(STAGES.map(([k]) => [k, rows.filter((r) => r.w.stage === k).length]));
  const max = Math.max(1, ...Object.values(byStage));
  const filled = shifts30.filter((s) => s.status === "BOOKED").length;
  const posted = shifts30.filter((s) => s.status !== "CANCELLED").length;
  const graduates = rows.filter((r) => r.w.graduatedAt);
  const activated = graduates.filter((r) => r.worked > 0).length;

  return (
    <StaffShell title="Western Sydney campus" subtitle="RTO console" nav={[["/rto", "Pipeline"]]}>
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-4">
          <Metric label="Students and graduates" value={String(rows.length)} />
          <Metric label="Shift fill rate (30 days)" value={posted ? `${Math.round((filled / posted) * 100)}%` : "—"} hint="Pilot target 70%" />
          <Metric label="Graduates with a first shift" value={graduates.length ? `${Math.round((activated / graduates.length) * 100)}%` : "—"} hint="Target 50% within 30 days" />
          <Metric label="Partner facilities" value={String(facilities.length)} />
        </div>

        <Card>
          <SectionTitle>Cohort pipeline</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-5">
            {STAGES.map(([k, label]) => (
              <div key={k}>
                <p className="text-sm text-zinc-500">{label}</p>
                <p className="text-2xl font-bold">{byStage[k]}</p>
                <Progress value={byStage[k]} max={max} />
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-0">
          <div className="border-b border-black/5 px-4 py-3">
            <h2 className="font-semibold">Readiness by student</h2>
            <p className="text-xs text-zinc-500">What each student still needs before they can take a shift. Credential expiry within 60 days is flagged.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-2">Student</th>
                  <th className="px-4 py-2">Stage</th>
                  <th className="px-4 py-2 w-40">Ready to work</th>
                  <th className="px-4 py-2">Still needed</th>
                  <th className="px-4 py-2">Shifts</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ w, items, done, worked, expiring }) => (
                  <tr key={w.id} className="border-t border-black/5 align-top">
                    <td className="px-4 py-2">
                      <p className="font-medium">{w.name}</p>
                      <p className="text-xs text-zinc-500">
                        {w.studentId} · {w.cohort?.course.split(" ")[0]} {w.visaType === "STUDENT" ? "· student visa" : ""}
                      </p>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">{STAGES.find(([k]) => k === w.stage)?.[1]}</td>
                    <td className="px-4 py-2">
                      <p className="mb-1 text-xs">
                        {done} of {items.length}
                      </p>
                      <Progress value={done} max={items.length} tone={done === items.length ? "brand" : "amber"} />
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap gap-1">
                        {items.filter((i) => !i.done).map((i) => (
                          <Pill key={i.key} tone="amber">
                            {i.label}
                          </Pill>
                        ))}
                        {expiring.map((c) => (
                          <Pill key={c.type} tone="red">
                            {CREDENTIAL_LABELS[c.type]} expires in {daysUntil(c.expiresAt!, now)}d
                          </Pill>
                        ))}
                        {done === items.length && expiring.length === 0 && <Pill tone="green">Ready</Pill>}
                      </div>
                    </td>
                    <td className="px-4 py-2">{worked}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <SectionTitle>Partner facilities</SectionTitle>
          <ul className="divide-y divide-black/5 text-sm">
            {facilities.map((f) => {
              const open = shifts30.filter((s) => s.facilityId === f.id && s.status === "OPEN" && s.startsAt > now).length;
              return (
                <li key={f.id} className="flex justify-between py-2">
                  <span>
                    <b>{f.name}</b> <span className="text-zinc-500">· {f.suburb}</span>
                  </span>
                  <span className="text-zinc-600">
                    {f._count.shifts} shifts posted · {open} open now
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </StaffShell>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <p className="text-sm text-zinc-500">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
      {hint && <p className="text-xs text-zinc-400">{hint}</p>}
    </Card>
  );
}
