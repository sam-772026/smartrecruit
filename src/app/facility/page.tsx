import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/compliance";
import { fmtShift } from "@/lib/time";
import { Card, Pill } from "@/components/ui";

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

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Upcoming shifts" value={upcoming.length} />
        <Stat label="Still to fill" value={open} />
        <Stat label="Booked" value={upcoming.filter((x) => x.status === "BOOKED").length} />
      </div>

      <Card className="p-0">
        <div className="flex items-center justify-between border-b border-black/5 px-4 py-3">
          <h2 className="font-semibold">Upcoming shifts</h2>
          <Link href="/facility/new" className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700">
            Post a shift
          </Link>
        </div>
        <ShiftTable shifts={upcoming} />
      </Card>

      {past.length > 0 && (
        <Card className="p-0">
          <h2 className="border-b border-black/5 px-4 py-3 font-semibold">Last 7 days</h2>
          <ShiftTable shifts={past} />
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <p className="text-sm text-zinc-500">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
    </Card>
  );
}

type Row = Awaited<ReturnType<typeof db.shift.findMany<{ include: { bookings: { include: { worker: true } } } }>>>[number];

function ShiftTable({ shifts }: { shifts: Row[] }) {
  if (shifts.length === 0) return <p className="px-4 py-6 text-sm text-zinc-500">No shifts.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-zinc-500">
          <tr>
            <th className="px-4 py-2">When</th>
            <th className="px-4 py-2">Role</th>
            <th className="px-4 py-2">Status</th>
            <th className="px-4 py-2">Worker</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {shifts.map((x) => {
            const [label, tone] = STATUS[x.status];
            const b = x.bookings[0];
            return (
              <tr key={x.id} className="border-t border-black/5">
                <td className="px-4 py-2 whitespace-nowrap">{fmtShift(x.startsAt, x.endsAt)}</td>
                <td className="px-4 py-2">{ROLE_LABELS[x.role]}</td>
                <td className="px-4 py-2">
                  <Pill tone={tone}>{label}</Pill>
                </td>
                <td className="px-4 py-2">{b?.worker.name ?? "—"}</td>
                <td className="px-4 py-2 text-right">
                  <Link href={`/facility/shifts/${x.id}`} className="font-semibold text-brand-700">
                    {x.status === "OPEN" ? "See matches" : "View"}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
