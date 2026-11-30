import Link from "next/link";
import { requireSession } from "@/lib/session";
import { PERIODS, TARGETS, asPeriod, loadOutcomes } from "@/lib/outcomes-store";
import { RtoShell } from "@/components/RtoShell";
import { Card, Pill, SectionTitle, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

const STAGE = { ENROLLED: "Enrolled", PLACEMENT: "On placement", JOB_READY: "Job ready", ACTIVE: "Active", EMPLOYED: "Employed" } as Record<string, string>;
const fmt = (v: number | null, unit = "") => (v === null ? "Not enough data" : `${v}${unit}`);
const day = (d: Date | null) => (d ? d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" }) : "");

function Stat({ label, value, detail, target }: { label: string; value: string; detail?: string; target?: { met: boolean | null; text: string } }) {
  return (
    <Card>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {detail && <p className="mt-1 text-xs text-muted">{detail}</p>}
      {target && <div className="mt-2"><Pill tone={target.met === null ? "grey" : target.met ? "green" : "amber"}>{target.text}</Pill></div>}
    </Card>
  );
}

export default async function OutcomesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const period = asPeriod((await searchParams).period);
  const o = await loadOutcomes(period);
  const vsTarget = (v: number | null, t: number) => ({ met: v === null ? null : v >= t, text: `Pilot target ${t}%` });

  return (
    <RtoShell>
      <PageHeader title="Outcomes" subtitle="How graduates are doing on the platform, against the pilot targets." />
      <div className="space-y-6">
        <SectionTitle
          action={
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {Object.entries(PERIODS).map(([k, label]) => (
                <Link key={k} href={`/rto/outcomes?period=${k}`} className={`rounded-full px-3 py-1 ${k === period ? "bg-accent text-on-accent" : "bg-surface text-ink hover:bg-line"}`}>{label}</Link>
              ))}
              <a href={`/api/rto/outcomes.csv?period=${period}`} className="rounded-control border border-line-strong px-3 py-1 font-medium hover:bg-surface">Download CSV</a>
            </div>
          }
        >
          Pilot outcomes
        </SectionTitle>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Shifts filled" value={fmt(o.fillRate, "%")} detail={`${o.filled} of ${o.posted} shifts that started in the period`} target={vsTarget(o.fillRate, TARGETS.fillRate)} />
          <Stat label="Graduates working within 30 days" value={fmt(o.graduateRate30, "%")} detail={o.graduates ? `${o.graduatesWithShift30} of ${o.graduates} graduates` : "Counts graduates from at least 30 days ago"} target={vsTarget(o.graduateRate30, TARGETS.graduateRate30)} />
          <Stat label="Median time to fill" value={o.medianHoursToFill === null ? "Not enough data" : `${Math.round(o.medianHoursToFill)} hours`} detail="From posting to a worker accepting" />
          <Stat label="Median days to first shift" value={fmt(o.medianDaysToFirstShift, o.medianDaysToFirstShift === null ? "" : " days")} detail="After graduating" />
          <Stat label="Active workers" value={String(o.activeWorkers)} detail={o.shiftsPerActiveWorker === null ? undefined : `${o.shiftsPerActiveWorker} shifts each on average`} />
          <Stat label="Facilities rebooking the same worker" value={fmt(o.repeatRate, "%")} detail="Shifts where the facility had booked that worker before" />
          <Stat label="First aid and CPR renewed with you" value={String(o.renewedByRto)} detail={`${o.lapsedNow} credentials have lapsed right now`} />
          <Stat label="Supervisors who would rehire" value={fmt(o.rehireRate, "%")} detail={`${o.referencesReceived} placement references received`} />
        </div>

        {o.byCohort.length > 0 && (
          <Card>
            <p className="font-semibold">By cohort</p>
            <table className="mt-2 w-full text-left text-sm">
              <thead className="text-xs text-muted"><tr><th className="py-1">Cohort</th><th>Graduates</th><th>Working within 30 days</th></tr></thead>
              <tbody>
                {o.byCohort.map((c) => (
                  <tr key={c.cohort} className="border-t border-line"><td className="py-2">{c.cohort}</td><td>{c.graduates}</td><td>{c.withShift30} ({Math.round((c.withShift30 / c.graduates) * 100)}%)</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        <Card>
          <p className="font-semibold">Students</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr><th className="py-1 pr-3">Student</th><th className="pr-3">Cohort</th><th className="pr-3">Stage</th><th className="pr-3">Graduated</th><th className="pr-3">First shift</th><th className="pr-3">Shifts</th><th>Ready to work</th></tr>
              </thead>
              <tbody>
                {o.students.map((s) => (
                  <tr key={s.studentId + s.name} className="border-t border-line">
                    <td className="py-2 pr-3"><div className="font-medium">{s.name}</div><div className="text-xs text-muted">{s.studentId}</div></td>
                    <td className="pr-3 text-xs">{s.cohort}</td>
                    <td className="pr-3">{STAGE[s.stage] ?? s.stage}</td>
                    <td className="pr-3 text-xs">{day(s.graduatedAt)}</td>
                    <td className="pr-3 text-xs">{day(s.firstShiftAt)}{s.daysToFirstShift !== null ? ` (${s.daysToFirstShift} days)` : ""}</td>
                    <td className="pr-3">{s.shiftsCompleted}</td>
                    <td>{s.readiness}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <p className="text-xs text-muted">Figures cover everyone in CareMatch. Facilities and workers never see this page.</p>
      </div>
    </RtoShell>
  );
}
