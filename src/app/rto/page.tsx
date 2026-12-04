import { db } from "@/lib/db";
import { loadAllWorkers, toMatchWorker } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS, expiringSoon, readiness } from "@/lib/compliance";
import { daysUntil } from "@/lib/time";
import { RtoShell } from "@/components/RtoShell";
import Link from "next/link";
import { Card, LinkButton, PageHeader, Pill, Progress, Stat } from "@/components/ui";
import { Icon } from "@/components/icons";

export const dynamic = "force-dynamic";

const STAGES = [
  ["ENROLLED", "Enrolled"],
  ["PLACEMENT", "On placement"],
  ["JOB_READY", "Job ready"],
  ["ACTIVE", "Active on platform"],
  ["EMPLOYED", "Employed"],
] as const;

export default async function RtoConsole({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const sp = await searchParams;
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

  const fill = posted ? Math.round((filled / posted) * 100) : null;
  const firstShift = graduates.length ? Math.round((activated / graduates.length) * 100) : null;

  // What needs the RTO today: lapsing credentials first, then students closest to ready.
  const expiringSoonest = rows
    .flatMap((r) => r.expiring.map((c) => ({ r, c, days: daysUntil(c.expiresAt!, now) })))
    .sort((a, b) => a.days - b.days);
  const almostReady = rows
    .filter((r) => r.done < r.items.length && r.w.stage !== "ENROLLED")
    .sort((a, b) => a.items.length - a.done - (b.items.length - b.done))
    .slice(0, 3);

  // Readiness table filters (search by name or student ID, and stage).
  const q = (sp.q ?? "").trim().toLowerCase();
  const stageFilter = STAGES.some(([k]) => k === sp.stage) ? sp.stage : undefined;
  const shown = rows
    .filter((r) => (!q || r.w.name.toLowerCase().includes(q) || (r.w.studentId ?? "").toLowerCase().includes(q)) && (!stageFilter || r.w.stage === stageFilter))
    .sort((a, b) => (sp.sort === "name" ? a.w.name.localeCompare(b.w.name) : a.items.length - a.done - (b.items.length - b.done) || a.w.name.localeCompare(b.w.name)));
  const filterHref = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = { q: sp.q, stage: stageFilter, sort: sp.sort, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) next.set(k, v);
    const qs = next.toString();
    return qs ? `/rto?${qs}#readiness` : "/rto#readiness";
  };

  return (
    <RtoShell>
      <PageHeader
        title="Overview"
        subtitle={`${rows.length} students and graduates · ${facilities.length} partner facilities`}
        actions={<LinkButton href="/rto/import" variant="secondary" icon="upload">Import records</LinkButton>}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card className="self-start p-0">
          <div className="flex items-baseline justify-between px-4 pb-2 pt-4">
            <h2 className="font-semibold">Needs attention</h2>
            <span className="text-xs text-muted">Most urgent first</span>
          </div>
          {expiringSoonest.length === 0 && almostReady.length === 0 && <p className="px-4 pb-4 text-sm text-muted">Nothing needs you right now.</p>}
          <ul className="divide-y divide-line">
            {expiringSoonest.map(({ r, c, days }) => (
              <li key={r.w.id + c.type} className="flex items-center gap-3 px-4 py-3">
                <span className={`grid size-8 shrink-0 place-items-center rounded-control ${days <= 14 ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}><Icon name="clock" size={16} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{r.w.name}: {CREDENTIAL_LABELS[c.type]} expires in {days} days</p>
                  <p className="text-[13px] text-muted">{STAGES.find(([k]) => k === r.w.stage)?.[1]} · {r.w.studentId}</p>
                </div>
                <LinkButton href="/rto/refreshers" size="sm" variant={days <= 14 ? "primary" : "secondary"}>Renewals</LinkButton>
              </li>
            ))}
            {almostReady.map((r) => (
              <li key={r.w.id} className="flex items-center gap-3 px-4 py-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-control bg-info-soft text-info"><Icon name="layers" size={16} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{r.w.name} is {r.items.length - r.done === 1 ? "one step" : `${r.items.length - r.done} steps`} from ready</p>
                  <p className="truncate text-[13px] text-muted">{r.items.filter((i) => !i.done).map((i) => i.label).join(" · ")}</p>
                </div>
                <LinkButton href={filterHref({ q: r.w.studentId ?? r.w.name })} size="sm" variant="secondary">View</LinkButton>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Stat label="Shift fill rate, 30 days" value={fill === null ? "—" : `${fill}%`} target={fill === null ? undefined : { value: fill, goal: 70 }} hint="Pilot target 70%" />
            <Stat label="Graduates with a first shift" value={firstShift === null ? "—" : `${firstShift}%`} target={firstShift === null ? undefined : { value: firstShift, goal: 50 }} hint="Target 50% within 30 days" />
          </div>
          <Card>
            <h2 className="mb-3 font-semibold">Cohort</h2>
            <ul className="space-y-2">
              {STAGES.map(([k, label]) => (
                <li key={k}>
                  <Link href={filterHref({ stage: stageFilter === k ? undefined : k })} className="grid grid-cols-[120px_minmax(0,1fr)_24px] items-center gap-3 rounded text-[13px] hover:text-ink">
                    <span className={stageFilter === k ? "font-semibold text-ink" : "text-muted"}>{label}</span>
                    <span className="h-2.5 rounded-full bg-surface"><span className="block h-full rounded-full bg-accent" style={{ width: `${(byStage[k] / max) * 100}%` }} /></span>
                    <b className="tabular text-right">{byStage[k]}</b>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="mb-2 font-semibold">Partner facilities</h2>
            <ul className="divide-y divide-line text-sm">
              {facilities.map((f) => {
                const open = shifts30.filter((s) => s.facilityId === f.id && s.status === "OPEN" && s.startsAt > now).length;
                return (
                  <li key={f.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 truncate">{f.name} <span className="text-muted">· {f.suburb}</span></span>
                    <span className="tabular whitespace-nowrap text-muted">{f._count.shifts} posted · <b className="text-ink">{open}</b> open</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>

      <section id="readiness" className="mt-8">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold">Readiness by student</h2>
            <p className="text-[13px] text-muted">What each student still needs before they can take a shift. Credential expiry within 60 days is flagged.</p>
          </div>
          <form action="/rto" className="flex items-center gap-2" role="search">
            {stageFilter && <input type="hidden" name="stage" value={stageFilter} />}
            {sp.sort && <input type="hidden" name="sort" value={sp.sort} />}
            <label htmlFor="q" className="sr-only">Search students</label>
            <input id="q" name="q" defaultValue={sp.q} placeholder="Search name or student ID" className="h-9 w-56 rounded-control border border-line-strong bg-raised px-3 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm" />
          </form>
        </div>
        <div className="mb-3 flex flex-wrap gap-1.5 text-[13px]">
          <FilterChip href={filterHref({ stage: undefined })} on={!stageFilter}>All</FilterChip>
          {STAGES.map(([k, label]) => <FilterChip key={k} href={filterHref({ stage: k })} on={stageFilter === k}>{label} <span className="tabular text-faint">{byStage[k]}</span></FilterChip>)}
          <span className="ml-auto flex items-center gap-1.5 text-muted">
            Sort:
            <FilterChip href={filterHref({ sort: undefined })} on={sp.sort !== "name"}>Closest to ready</FilterChip>
            <FilterChip href={filterHref({ sort: "name" })} on={sp.sort === "name"}>Name</FilterChip>
          </span>
        </div>
        <Card className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="border-b border-line px-4 py-2 font-medium">Student</th>
                  <th className="border-b border-line px-4 py-2 font-medium">Stage</th>
                  <th className="w-40 border-b border-line px-4 py-2 font-medium">Ready to work</th>
                  <th className="border-b border-line px-4 py-2 font-medium">Still needed</th>
                  <th className="border-b border-line px-4 py-2 text-right font-medium">Shifts</th>
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-muted">No students match. <Link href="/rto#readiness" className="font-medium text-accent-ink">Clear filters</Link></td></tr>
                )}
                {shown.map(({ w, items, done, worked, expiring }) => (
                  <tr key={w.id} className="border-b border-line align-top last:border-b-0">
                    <td className="px-4 py-3">
                      <p className="font-medium">{w.name}</p>
                      <p className="text-xs text-muted">
                        {w.studentId} · {w.cohort?.course.split(" ")[0]} {w.visaType === "STUDENT" ? "· student visa" : ""}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{STAGES.find(([k]) => k === w.stage)?.[1]}</td>
                    <td className="px-4 py-3">
                      <p className="tabular mb-1.5 text-xs text-muted">{done} of {items.length}</p>
                      <Progress value={done} max={items.length} tone={done === items.length ? "brand" : "amber"} label={`${w.name}: ${done} of ${items.length} ready`} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                        {expiring.map((c) => (
                          <Pill key={c.type} tone="red">{CREDENTIAL_LABELS[c.type]} expires in {daysUntil(c.expiresAt!, now)}d</Pill>
                        ))}
                        {items.filter((i) => !i.done).map((i) => (
                          <Pill key={i.key} tone="amber">{i.label}</Pill>
                        ))}
                        {done === items.length && expiring.length === 0 && <Pill tone="green">Ready</Pill>}
                        {!w.privacyConsentAt && <Pill tone="grey">Privacy notice not agreed yet</Pill>}
                      </div>
                    </td>
                    <td className="tabular px-4 py-3 text-right">{worked}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>
    </RtoShell>
  );
}

function FilterChip({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={on ? "true" : undefined} className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition-colors ${on ? "border-ink bg-ink text-canvas" : "border-line text-muted hover:border-line-strong hover:text-ink"}`}>
      {children}
    </Link>
  );
}
