import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/compliance";
import { fmtShift } from "@/lib/time";
import { Card, EmptyState, LinkButton, PageHeader, Pill } from "@/components/ui";
import { Icon } from "@/components/icons";

export const dynamic = "force-dynamic";

const STATUS: Record<string, [string, "green" | "amber" | "blue" | "grey"]> = {
  OPEN: ["Open", "amber"],
  OFFERED: ["Offer sent", "blue"],
  BOOKED: ["Booked", "green"],
  CANCELLED: ["Cancelled", "grey"],
};

export default async function FacilityShifts() {
  const s = await requireSession("facility");
  const now = new Date();
  const shifts = await db.shift.findMany({
    where: { facilityId: s.id, endsAt: { gt: new Date(now.getTime() - 7 * 86_400_000) } },
    include: { bookings: { where: { status: { in: ["OFFERED", "ACCEPTED"] } }, include: { worker: true } } },
    orderBy: { startsAt: "asc" },
  });
  const upcoming = shifts.filter((x) => x.startsAt > now);
  const past = shifts.filter((x) => x.startsAt <= now);
  const open = upcoming.filter((x) => x.status === "OPEN").length;

  const booked = upcoming.filter((x) => x.status === "BOOKED").length;
  const offered = upcoming.filter((x) => x.status === "OFFERED").length;

  return (
    <div>
      <PageHeader
        title="Shifts"
        subtitle={`${upcoming.length} upcoming · ${open} to fill · ${offered} waiting on a worker · ${booked} booked`}
        actions={<LinkButton href="/facility/new" icon="plus">Post a shift</LinkButton>}
      />

      {open > 0 && (
        <div className="mb-6 flex items-center gap-3 rounded-card bg-warn-soft px-4 py-3 text-sm">
          <Icon name="alert" className="text-warn" />
          <p className="flex-1">
            <b>{open} {open === 1 ? "shift needs" : "shifts need"} a worker.</b> Open one to see your compliant shortlist and send an offer.
          </p>
        </div>
      )}

      <section aria-labelledby="up-h" className="mb-8">
        <h2 id="up-h" className="mb-2 text-[13px] font-semibold text-muted">Upcoming</h2>
        <ShiftTable shifts={upcoming} empty={<EmptyState icon="calendar" title="No upcoming shifts">Post a shift and we&apos;ll shortlist compliant workers straight away.</EmptyState>} />
      </section>

      {past.length > 0 && (
        <section aria-labelledby="past-h">
          <h2 id="past-h" className="mb-2 text-[13px] font-semibold text-muted">Last 7 days</h2>
          <ShiftTable shifts={past} />
        </section>
      )}
    </div>
  );
}

type Row = Awaited<ReturnType<typeof db.shift.findMany<{ include: { bookings: { include: { worker: true } } } }>>>[number];

const STAGES = ["OPEN", "OFFERED", "BOOKED"] as const;

/** Shortlist → offer sent → booked, as three small steps. */
function Stages({ status }: { status: string }) {
  const at = STAGES.indexOf(status as (typeof STAGES)[number]);
  if (at < 0) return null;
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {STAGES.map((st, i) => (
        <span key={st} className={`h-1 w-5 rounded-full ${i <= at ? (status === "BOOKED" ? "bg-ok" : status === "OFFERED" ? "bg-info" : "bg-warn") : "bg-line"}`} />
      ))}
    </span>
  );
}

function ShiftTable({ shifts, empty }: { shifts: Row[]; empty?: React.ReactNode }) {
  if (shifts.length === 0) return <Card className="p-0">{empty ?? <p className="px-4 py-6 text-sm text-muted">No shifts.</p>}</Card>;
  return (
    <Card className="p-0">
      <ul className="divide-y divide-line">
        {shifts.map((x) => {
          const [label, tone] = STATUS[x.status];
          const b = x.bookings[0];
          return (
            <li key={x.id}>
              <Link href={`/facility/shifts/${x.id}`} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-surface sm:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.6fr)_auto]">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{fmtShift(x.startsAt, x.endsAt)}</span>
                  <span className="block text-[13px] text-muted">{ROLE_LABELS[x.role]}</span>
                </span>
                <span className="flex items-center gap-3 justify-self-end sm:justify-self-start">
                  <Pill tone={tone}>{label}</Pill>
                  {x.urgent && x.status === "OPEN" && <Pill tone="red">Urgent</Pill>}
                  <span className="hidden sm:inline"><Stages status={x.status} /></span>
                </span>
                <span className="col-span-2 truncate text-[13px] text-muted sm:col-span-1 sm:text-sm sm:text-ink">{b?.worker.name ?? (x.status === "OPEN" ? "No one yet" : "")}</span>
                <span className="hidden items-center gap-1 text-sm font-medium text-accent-ink sm:flex">
                  {x.status === "OPEN" ? "See matches" : "View"}
                  <Icon name="chevronRight" size={16} className="transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
