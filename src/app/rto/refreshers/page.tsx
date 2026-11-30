import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS, expiringSoon } from "@/lib/compliance";
import { RENEWABLE, alertStage } from "@/lib/alerts";
import { daysUntil, fmtShift } from "@/lib/time";
import { RtoShell } from "@/components/RtoShell";
import { Button, Card, Pill, SectionTitle, PageHeader } from "@/components/ui";
import { addRefresherSession, markAttendance, runAlertsNow } from "../actions";
import { Flash, field } from "../_parts";

export const dynamic = "force-dynamic";

export default async function RefreshersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const sp = await searchParams;
  const now = new Date();
  const [sessions, workers, sent] = await Promise.all([
    db.refresherSession.findMany({
      where: { endsAt: { gt: new Date(now.getTime() - 14 * 86_400_000) } },
      include: { bookings: { where: { status: { not: "CANCELLED" } }, include: { worker: { select: { name: true } } } } },
      orderBy: { startsAt: "asc" },
    }),
    db.worker.findMany({ include: { credentials: true, refresherBookings: { where: { status: "BOOKED" }, include: { session: true } } }, orderBy: { name: "asc" } }),
    db.notification.findMany({ where: { kind: "expiry" }, select: { dedupeKey: true } }),
  ]);
  const sentKeys = new Set(sent.map((s) => s.dedupeKey));

  // Latest credential per type, expiring in the next 60 days or lapsed in the last 30.
  const expiring = workers.flatMap((w) => {
    const latest = new Map<string, (typeof w.credentials)[number]>();
    for (const c of w.credentials) if (c.status === "VERIFIED" && (!latest.has(c.type) || (c.expiresAt ?? new Date(8.64e15)) > (latest.get(c.type)!.expiresAt ?? new Date(8.64e15)))) latest.set(c.type, c);
    const soon = expiringSoon([...latest.values()], now, 60) as typeof w.credentials;
    const lapsed = [...latest.values()].filter((c) => c.expiresAt && c.expiresAt < now && daysUntil(c.expiresAt, now) >= -30);
    return [...lapsed, ...soon].map((c) => ({ w, c, booked: w.refresherBookings.find((b) => b.session.credentialType === c.type && b.session.startsAt > now) }));
  }).sort((a, b) => a.c.expiresAt!.getTime() - b.c.expiresAt!.getTime());

  return (
    <RtoShell>
      <PageHeader title="Renewals and alerts" subtitle="Credentials expiring soon, reminders sent, and refresher sessions." />
      <div className="space-y-6">
        {sp.sent && <Flash tone="green">Reminder sweep done: {sp.sent} new alert{sp.sent === "1" ? "" : "s"} sent.</Flash>}
        {sp.added && <Flash tone="green">Session added. Students with that credential expiring can book it now.</Flash>}
        {sp.marked && <Flash tone="green">Attendance saved. Attended students have their wallet updated.</Flash>}
        {sp.error && <Flash tone="red">{sp.error}</Flash>}

        <Card className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div>
              <h2 className="font-semibold">Expiring in the next 60 days</h2>
              <p className="text-xs text-muted">Reminders go out automatically at 60, 30 and 7 days and on the day it lapses. They pause once a refresher is booked.</p>
            </div>
            <form action={runAlertsNow}>
              <Button variant="secondary">Run reminders now</Button>
            </form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-2">Student</th>
                  <th className="px-4 py-2">Credential</th>
                  <th className="px-4 py-2">Expires</th>
                  <th className="px-4 py-2">Reminder</th>
                  <th className="px-4 py-2">Refresher</th>
                </tr>
              </thead>
              <tbody>
                {expiring.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-3 text-muted">Nothing expiring soon.</td></tr>
                )}
                {expiring.map(({ w, c, booked }) => {
                  const d = daysUntil(c.expiresAt!, now);
                  const stage = alertStage(c.expiresAt!, now);
                  return (
                    <tr key={c.id} className="border-t border-line">
                      <td className="px-4 py-2 font-medium">{w.name}</td>
                      <td className="px-4 py-2">{CREDENTIAL_LABELS[c.type]}</td>
                      <td className="px-4 py-2"><Pill tone={d < 0 ? "red" : d <= 30 ? "amber" : "grey"}>{d < 0 ? `Lapsed ${-d}d ago` : `In ${d} days`}</Pill></td>
                      <td className="px-4 py-2 text-xs text-muted">{stage !== null && sentKeys.has(`expiry:${c.id}:${stage}`) ? (stage === 0 ? "Expiry notice sent" : `${stage}-day reminder sent`) : booked ? "Paused, booked" : "Due on next run"}</td>
                      <td className="px-4 py-2 text-xs">
                        {booked ? <Pill tone="green">Booked {fmtShift(booked.session.startsAt, booked.session.endsAt).split(",").slice(0, 2).join(",")}</Pill> : RENEWABLE[c.type] ? <span className="text-warn">Not booked</span> : <span className="text-faint">Renewed outside the RTO</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <SectionTitle>Refresher sessions</SectionTitle>
            {sessions.map((s) => {
              const booked = s.bookings.filter((b) => b.status === "BOOKED").length;
              const started = s.startsAt <= now;
              return (
                <Card key={s.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{RENEWABLE[s.credentialType]?.course}</p>
                      <p className="text-sm text-muted">{fmtShift(s.startsAt, s.endsAt)} · {s.location}</p>
                    </div>
                    <Pill tone={booked >= s.capacity ? "amber" : "grey"}>{s.bookings.length} of {s.capacity} places</Pill>
                  </div>
                  {s.bookings.length > 0 && (
                    <ul className="mt-2 divide-y divide-line text-sm">
                      {s.bookings.map((b) => (
                        <li key={b.id} className="flex items-center justify-between py-1.5">
                          <span>{b.worker.name}</span>
                          {b.status === "BOOKED" ? (
                            started ? (
                              <span className="flex gap-1">
                                {(["ATTENDED", "NO_SHOW"] as const).map((o) => (
                                  <form key={o} action={markAttendance}>
                                    <input type="hidden" name="bookingId" value={b.id} />
                                    <input type="hidden" name="outcome" value={o} />
                                    <Button variant={o === "ATTENDED" ? "primary" : "secondary"} className="px-2 py-1 text-xs">{o === "ATTENDED" ? "Attended" : "Didn't attend"}</Button>
                                  </form>
                                ))}
                              </span>
                            ) : (
                              <Pill tone="blue">Booked</Pill>
                            )
                          ) : (
                            <Pill tone={b.status === "ATTENDED" ? "green" : "red"}>{b.status === "ATTENDED" ? "Attended, wallet updated" : "Didn't attend"}</Pill>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              );
            })}
          </div>
          <Card className="h-fit">
            <SectionTitle>Add a session</SectionTitle>
            <form action={addRefresherSession} className="space-y-3 text-sm">
              <select name="type" className={field}>
                {Object.entries(RENEWABLE).map(([k, v]) => (
                  <option key={k} value={k}>{v.course}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" name="date" required className={field} />
                <input type="time" name="start" required defaultValue="09:00" className={field} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label>Hours<input type="number" name="hours" min={1} max={10} defaultValue={4} className={field} /></label>
                <label>Places<input type="number" name="capacity" min={1} max={60} defaultValue={12} className={field} /></label>
              </div>
              <input name="location" required defaultValue="Parramatta campus, Level 2, 10 Smith St" className={field} />
              <Button className="w-full">Add session</Button>
            </form>
          </Card>
        </div>
      </div>
    </RtoShell>
  );
}
