import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS, type CredentialType } from "@/lib/compliance";
import { RENEWABLE, refresherBlocker } from "@/lib/alerts";
import { fmtDay, fmtShift } from "@/lib/time";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, Pill, SectionTitle } from "@/components/ui";
import { bookRefresherSession, cancelRefresherBooking } from "../m3-actions";

export const dynamic = "force-dynamic";

export default async function RefresherPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("worker");
  const sp = await searchParams;
  const type = sp.type as CredentialType;
  const course = RENEWABLE[type];
  if (!course) redirect("/worker?tab=wallet");
  const now = new Date();
  const [sessions, mine, cred] = await Promise.all([
    db.refresherSession.findMany({ where: { credentialType: type, startsAt: { gt: now } }, include: { bookings: true }, orderBy: { startsAt: "asc" } }),
    db.refresherBooking.findMany({ where: { workerId: s.id }, include: { session: true } }),
    db.credential.findFirst({ where: { workerId: s.id, type, status: "VERIFIED" }, orderBy: { expiresAt: "desc" } }),
  ]);
  const current = mine.find((b) => b.status === "BOOKED" && b.session.credentialType === type && b.session.startsAt > now);
  const allBookings = sessions.flatMap((x) => x.bookings).concat(mine);

  return (
    <WorkerSubpage title={`${CREDENTIAL_LABELS[type]} refresher`}>
      {sp.booked && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">You&apos;re booked in. Reminders for this credential are paused while you&apos;re booked.</p>}
      {sp.error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">{sp.error}</p>}
      <Card className="text-sm">
        <p className="font-semibold">{course.course}</p>
        <p className="text-zinc-600">Run by your RTO at the campus. Renews your {CREDENTIAL_LABELS[type]} for {course.months >= 12 ? `${course.months / 12} year${course.months > 12 ? "s" : ""}` : `${course.months} months`}.</p>
        {cred?.expiresAt && <p className="mt-1 text-zinc-600">Your current one expires {fmtDay(cred.expiresAt)}.</p>}
      </Card>

      {current && (
        <Card className="ring-2 ring-brand-500">
          <SectionTitle>Your booking</SectionTitle>
          <p className="text-sm font-semibold">{fmtShift(current.session.startsAt, current.session.endsAt)}</p>
          <p className="text-sm text-zinc-600">{current.session.location}</p>
          {cred?.expiresAt && current.session.startsAt > cred.expiresAt && (
            <p className="mt-1 text-xs text-amber-800">This is after your current one expires, so you can&apos;t take shifts that need it in between.</p>
          )}
          <form action={cancelRefresherBooking} className="mt-3">
            <input type="hidden" name="bookingId" value={current.id} />
            <Button variant="secondary">Cancel booking</Button>
          </form>
        </Card>
      )}

      <SectionTitle>Upcoming sessions</SectionTitle>
      {sessions.length === 0 && <Card><p className="text-sm text-zinc-600">No sessions scheduled yet. The RTO adds new dates every month.</p></Card>}
      <div className="space-y-2">
        {sessions.map((x) => {
          const taken = x.bookings.filter((b) => b.status === "BOOKED").length;
          const left = x.capacity - taken;
          const mineHere = current?.sessionId === x.id;
          const blocker = mineHere ? null : refresherBlocker(x, s.id, allBookings, sessions, now);
          const late = cred?.expiresAt && x.startsAt > cred.expiresAt;
          return (
            <Card key={x.id} className="flex items-center justify-between gap-3 p-3">
              <div className="text-sm">
                <p className="font-medium">{fmtShift(x.startsAt, x.endsAt)}</p>
                <p className="text-xs text-zinc-500">
                  {left > 0 ? `${left} of ${x.capacity} places left` : "Full"}
                  {late ? " · after your expiry date" : ""}
                </p>
              </div>
              {mineHere ? (
                <Pill tone="green">Booked</Pill>
              ) : (
                <form action={bookRefresherSession}>
                  <input type="hidden" name="sessionId" value={x.id} />
                  <Button className="px-3 py-1.5" disabled={!!blocker} title={blocker ?? undefined}>
                    Book
                  </Button>
                </form>
              )}
            </Card>
          );
        })}
      </div>
    </WorkerSubpage>
  );
}
