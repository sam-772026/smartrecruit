import Link from "next/link";
import { db } from "@/lib/db";
import { loadWorker, toMatchShift, toMatchWorker } from "@/lib/data";
import { requireSession } from "@/lib/session";
import {
  CREDENTIAL_LABELS,
  ROLE_LABELS,
  SETTING_LABELS,
  STUDENT_VISA_FORTNIGHT_CAP_HOURS,
  checkEligibility,
  expiringSoon,
  fortnightsTouching,
  hoursWithin,
  inBreak,
  readiness,
} from "@/lib/compliance";
import { CULTURE_TAGS, SKILL_LABELS, scoreWorker } from "@/lib/matching";
import { RENEWABLE } from "@/lib/alerts";
import { WORKER_ADDABLE } from "@/lib/integrations/checks";
import { daysUntil, fmtDay, fmtShift } from "@/lib/time";
import { workerUpskill } from "@/lib/upskill-store";
import { TIER_NAMES } from "@/lib/upskill";
import { Button, Card, Pill, Progress, SectionTitle } from "@/components/ui";
import { acceptShift, declineShift, signOut } from "../actions";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

type Tab = "home" | "shifts" | "wallet";

const SCREEN_LINKS: Record<string, string> = { INTERVIEW: "/worker/interview", VIDEO: "/worker/video" };

export default async function WorkerApp({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireSession("worker");
  const sp = await searchParams;
  const tab: Tab = sp.tab === "shifts" || sp.tab === "wallet" ? sp.tab : "home";
  const worker = await loadWorker(session.id);
  if (!worker) redirect("/");
  const now = new Date();
  const mw = toMatchWorker(worker, null, now);

  const ready = readiness({ ...mw, interviewDone: worker.interviewDone, videoIntroDone: worker.videoIntroDone, placementHours: worker.placementHours }, now);
  const readyDone = ready.filter((r) => r.done).length;
  const allReady = readyDone === ready.length;
  const expiring = expiringSoon(worker.credentials, now);

  const [offers, upcoming, openShifts, unread, refreshers, refs] = await Promise.all([
    db.booking.findMany({ where: { workerId: worker.id, status: "OFFERED" }, include: { shift: { include: { facility: true } } }, orderBy: { createdAt: "desc" } }),
    db.booking.findMany({ where: { workerId: worker.id, status: "ACCEPTED", shift: { startsAt: { gt: now } } }, include: { shift: { include: { facility: true } } }, orderBy: { shift: { startsAt: "asc" } } }),
    db.shift.findMany({ where: { status: "OPEN", startsAt: { gt: now }, bookings: { none: { workerId: worker.id } } }, include: { facility: true }, orderBy: { startsAt: "asc" } }),
    db.notification.count({ where: { workerId: worker.id, readAt: null } }),
    db.refresherBooking.findMany({ where: { workerId: worker.id, status: "BOOKED", session: { startsAt: { gt: now } } }, include: { session: true } }),
    db.placementReference.findMany({ where: { workerId: worker.id }, select: { status: true } }),
  ]);
  const upskill = tab === "home" ? await workerUpskill(worker.id, now) : null;
  const topCourse = upskill?.recs[0];
  const refresherFor = (type: string) => refreshers.find((b) => b.session.credentialType === type);

  const feed = openShifts.map((s) => {
    const wHere = toMatchWorker(worker, s.facilityId, now);
    const ms = toMatchShift(s);
    const blockers = checkEligibility(wHere, ms);
    return { shift: s, blockers, match: blockers.length ? null : scoreWorker(wHere, ms, now) };
  });
  const eligible = feed.filter((f) => f.match).sort((a, b) => b.match!.score - a.match!.score);
  const hidden = feed.filter((f) => !f.match);

  // Visa hours: show the busiest Monday-start fortnight that includes today.
  let visa: { used: number; from: Date } | null = null;
  if (worker.visaType === "STUDENT") {
    const windows = fortnightsTouching(now, new Date(now.getTime() + 60_000));
    for (const w of windows) {
      const used = hoursWithin(mw.acceptedShifts, w.start, w.end);
      if (!visa || used > visa.used) visa = { used, from: w.start };
    }
  }
  const onBreak = inBreak(mw, now);

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-[#f5f7f6]">
      <header className="sticky top-0 z-10 flex items-center justify-between bg-brand-700 px-4 py-3 text-white">
        <div>
          <p className="text-xs opacity-80">CareMatch</p>
          <p className="font-semibold">Hi {worker.name.split(" ")[0]}</p>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/worker/alerts" className="relative text-sm" aria-label={`Alerts, ${unread} unread`}>
            🔔
            {unread > 0 && <span className="absolute -right-2 -top-1 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-ink">{unread}</span>}
          </Link>
          <form action={signOut}>
            <button className="text-xs opacity-80 hover:opacity-100">Switch user</button>
          </form>
        </div>
      </header>

      <main className="flex-1 space-y-4 p-4 pb-24">
        {sp.booked && <Banner tone="green">Shift booked. The facility has been told and it&apos;s in your upcoming shifts.</Banner>}
        {sp.blocked && <Banner tone="red">Couldn&apos;t book: {sp.blocked}</Banner>}
        {sp.taken && <Banner tone="amber">Sorry, someone else has just taken that shift.</Banner>}

        {tab === "home" && (
          <>
            {!allReady && (
              <Card>
                <SectionTitle>Ready to work</SectionTitle>
                <p className="mb-2 text-sm text-zinc-600">
                  {readyDone} of {ready.length} done. Finish these to start taking shifts.
                </p>
                <Progress value={readyDone} max={ready.length} />
                <ul className="mt-3 space-y-2">
                  {ready.map((r) => (
                    <li key={r.key} className="flex gap-2 text-sm">
                      <span className={r.done ? "text-emerald-600" : "text-zinc-400"}>{r.done ? "✓" : "○"}</span>
                      <div>
                        {!r.done && SCREEN_LINKS[r.key] ? (
                          <Link href={SCREEN_LINKS[r.key]} className="font-medium text-brand-700 underline">
                            {r.label} →
                          </Link>
                        ) : (
                          <p className={r.done ? "text-zinc-500" : "font-medium"}>{r.label}</p>
                        )}
                        {!r.done && <p className="text-xs text-zinc-500">{r.detail}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {expiring.length > 0 && (
              <Card className="border-amber-200 bg-amber-50">
                <SectionTitle>Expiring soon</SectionTitle>
                {expiring.map((c) => {
                  const booked = refresherFor(c.type);
                  return (
                    <div key={c.type} className="flex items-center justify-between gap-2 py-1 text-sm">
                      <span>
                        <b>{CREDENTIAL_LABELS[c.type]}</b> expires in {daysUntil(c.expiresAt!, now)} days
                        {booked && <span className="block text-xs text-emerald-800">Refresher booked {fmtDay(booked.session.startsAt)}</span>}
                      </span>
                      {RENEWABLE[c.type] ? (
                        <Link href={`/worker/refresher?type=${c.type}`} className="whitespace-nowrap rounded-lg bg-brand-600 px-2 py-1 text-xs font-semibold text-white">
                          {booked ? "View booking" : "Book refresher"}
                        </Link>
                      ) : (
                        <Link href="/worker?tab=wallet" className="whitespace-nowrap text-xs font-semibold text-brand-700">Renew →</Link>
                      )}
                    </div>
                  );
                })}
              </Card>
            )}

            {visa && (
              <Card>
                <SectionTitle>Student visa hours</SectionTitle>
                {onBreak ? (
                  <p className="text-sm text-zinc-600">You&apos;re in a scheduled course break, so the 48 hour limit doesn&apos;t apply right now.</p>
                ) : (
                  <>
                    <p className="mb-2 text-sm">
                      <b>{Math.round(visa.used)}</b> of {STUDENT_VISA_FORTNIGHT_CAP_HOURS} hours booked in the fortnight from {fmtDay(visa.from)}
                    </p>
                    <Progress value={visa.used} max={STUDENT_VISA_FORTNIGHT_CAP_HOURS} tone={visa.used >= 40 ? "amber" : "brand"} />
                    <p className="mt-2 text-xs text-zinc-500">We won&apos;t let you book a shift that takes you over the limit.</p>
                  </>
                )}
              </Card>
            )}

            {upskill && (
              <Card>
                <SectionTitle action={<Link href="/worker/courses" className="text-xs font-semibold text-brand-700">All courses →</Link>}>Training</SectionTitle>
                <p className="text-sm">
                  <b>{TIER_NAMES[upskill.tier]}</b> · {upskill.shifts} shift{upskill.shifts === 1 ? "" : "s"} in {upskill.settings.windowDays} days
                  {upskill.next && <span className="text-zinc-500"> · {upskill.next.needed} more for {TIER_NAMES[upskill.next.tier]}</span>}
                </p>
                {topCourse && (
                  <Link href="/worker/courses" className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm">
                    <span>
                      <span className="block text-xs text-brand-700">{topCourse.reason}</span>
                      <b>{topCourse.course.title}</b>
                    </span>
                    <Pill tone={upskill.price(topCourse.course).cents === 0 ? "green" : "grey"}>{upskill.price(topCourse.course).label}</Pill>
                  </Link>
                )}
              </Card>
            )}

            {offers.length > 0 && (
              <section>
                <SectionTitle>Shift offers for you</SectionTitle>
                <div className="space-y-3">
                  {offers.map((o) => (
                    <ShiftCard key={o.id} shift={o.shift} reasons={o.reasons} highlight>
                      <form action={acceptShift} className="flex-1">
                        <input type="hidden" name="shiftId" value={o.shiftId} />
                        <Button className="w-full">Accept</Button>
                      </form>
                      <form action={declineShift} className="flex-1">
                        <input type="hidden" name="shiftId" value={o.shiftId} />
                        <Button variant="secondary" className="w-full">Decline</Button>
                      </form>
                    </ShiftCard>
                  ))}
                </div>
              </section>
            )}

            <section>
              <SectionTitle>Upcoming shifts</SectionTitle>
              {upcoming.length === 0 ? (
                <Card>
                  <p className="text-sm text-zinc-600">Nothing booked yet.</p>
                  {allReady && (
                    <Link href="/worker?tab=shifts" className="mt-2 inline-block text-sm font-semibold text-brand-700">
                      Find shifts →
                    </Link>
                  )}
                </Card>
              ) : (
                <div className="space-y-3">
                  {upcoming.map((b) => (
                    <ShiftCard key={b.id} shift={b.shift}>
                      <Pill tone="green">Booked</Pill>
                    </ShiftCard>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {tab === "shifts" && (
          <>
            <SectionTitle>Shifts for you</SectionTitle>
            {eligible.length === 0 && <Card><p className="text-sm text-zinc-600">No shifts you can take right now.</p></Card>}
            <div className="space-y-3">
              {eligible.map(({ shift, match }) => (
                <ShiftCard key={shift.id} shift={shift} reasons={match!.reasons} score={match!.score}>
                  <form action={acceptShift} className="flex-1">
                    <input type="hidden" name="shiftId" value={shift.id} />
                    <Button className="w-full">Accept</Button>
                  </form>
                  <form action={declineShift} className="flex-1">
                    <input type="hidden" name="shiftId" value={shift.id} />
                    <Button variant="secondary" className="w-full">Pass</Button>
                  </form>
                </ShiftCard>
              ))}
            </div>
            {hidden.length > 0 && (
              <Card>
                <SectionTitle>{hidden.length} shifts you can&apos;t take yet</SectionTitle>
                <ul className="space-y-2 text-sm">
                  {hidden.map(({ shift, blockers }) => (
                    <li key={shift.id}>
                      <p className="font-medium">
                        {shift.facility.name} · {fmtShift(shift.startsAt, shift.endsAt)}
                      </p>
                      <p className="text-xs text-rose-700">{blockers.map((b) => b.message).join("; ")}</p>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}

        {tab === "wallet" && (
          <>
            <SectionTitle>Credential wallet</SectionTitle>
            <div className="space-y-2">
              {(Object.keys(CREDENTIAL_LABELS) as (keyof typeof CREDENTIAL_LABELS)[])
                .filter((t) => worker.credentials.some((c) => c.type === t) || ["NDIS_SCREENING", "POLICE_CHECK", "FIRST_AID", "CPR", "CODE_OF_CONDUCT"].includes(t) || (t === "VISA_WORK_RIGHTS" && worker.visaType !== "CITIZEN" && worker.visaType !== "PERMANENT_RESIDENT"))
                .map((t) => {
                  // Newest first, so a renewed credential replaces the old one here.
                  const c = worker.credentials.filter((x) => x.type === t).sort((x, y) => (y.expiresAt?.getTime() ?? 8.64e15) - (x.expiresAt?.getTime() ?? 8.64e15))[0];
                  const days = c?.expiresAt ? daysUntil(c.expiresAt, now) : null;
                  const tone = !c ? "grey" : c.status === "PENDING" ? "blue" : c.status === "REJECTED" ? "red" : days !== null && days < 0 ? "red" : days !== null && days <= 60 ? "amber" : "green";
                  const label = !c ? "Missing" : c.status === "PENDING" ? "Checking" : c.status === "REJECTED" ? "Rejected" : days !== null && days < 0 ? "Expired" : days !== null && days <= 60 ? `${days} days left` : "Verified";
                  return (
                    <Card key={t} className="flex items-center justify-between gap-3 p-3">
                      <div>
                        <p className="text-sm font-medium">{CREDENTIAL_LABELS[t]}</p>
                        <p className="text-xs text-zinc-500">
                          {c?.number ? `${c.number} · ` : ""}
                          {c?.expiresAt ? `Expires ${fmtDay(c.expiresAt)}` : !c ? "Not added yet" : c.status === "VERIFIED" ? "No expiry" : c.status === "PENDING" ? "Sent for checking" : "Not accepted"}
                          {c?.verifiedBy ? ` · ${c.verifiedBy}` : ""}
                        </p>
                        {c?.status === "REJECTED" && c.reviewNote && <p className="text-xs text-amber-800">{c.reviewNote}</p>}
                        {WORKER_ADDABLE.includes(t) && (!c || c.status === "REJECTED" || tone === "amber" || tone === "red") && (
                          <Link href={`/worker/checks?type=${t}`} className="mr-3 text-xs font-semibold text-brand-700">{c ? "Add the new one →" : "Add it →"}</Link>
                        )}
                        {RENEWABLE[t] && (tone === "amber" || tone === "red" || !c) && (
                          <Link href={`/worker/refresher?type=${t}`} className="text-xs font-semibold text-brand-700">
                            {refresherFor(t) ? `Refresher booked ${fmtDay(refresherFor(t)!.session.startsAt)}` : "Book a course with the RTO →"}
                          </Link>
                        )}
                      </div>
                      <Pill tone={tone}>{label}</Pill>
                    </Card>
                  );
                })}
            </div>

            <SectionTitle>Trainer-verified skills</SectionTitle>
            <Card>
              {worker.badges.length === 0 ? (
                <p className="text-sm text-zinc-600">Your trainers add badges as they sign off practical skills.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {worker.badges.map((b) => (
                    <li key={b.id}>
                      🏅 <b>{b.label}</b> <span className="text-zinc-500">· {b.trainerName}, {fmtDay(b.verifiedAt)}</span>
                      {b.evidence && <span className="block text-xs text-zinc-500">{b.evidence}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <SectionTitle>Screening</SectionTitle>
            <Card className="space-y-2 text-sm">
              <Link href="/worker/interview" className="flex justify-between">
                <span>AI screening interview</span>
                <Pill tone={worker.interviewDone ? "green" : "grey"}>{worker.interviewDone ? "Done" : "To do"}</Pill>
              </Link>
              <Link href="/worker/video" className="flex justify-between">
                <span>Video intro</span>
                <Pill tone={worker.videoIntroDone ? "green" : "grey"}>{worker.videoIntroDone ? "Recorded" : "To do"}</Pill>
              </Link>
              <Link href="/worker/reference" className="flex justify-between">
                <span>Placement reference</span>
                <Pill tone={refs.some((r) => r.status === "SUBMITTED") ? "green" : refs.length ? "blue" : "grey"}>
                  {refs.some((r) => r.status === "SUBMITTED") ? "Received" : refs.length ? "Requested" : "Ask your supervisor"}
                </Pill>
              </Link>
            </Card>

            <SectionTitle>Qualifications</SectionTitle>
            <Card className="text-sm">
              <p>{worker.cohort?.course}</p>
              <p className="text-xs text-zinc-500">
                {worker.unitsCompleted.length} units completed · {worker.placementHours} placement hours · imported from student record
              </p>
            </Card>
            <Link href="/worker/profile" className="block">
              <Card className="text-sm">
                <p className="flex justify-between font-medium">
                  <span>Languages and cultural knowledge</span>
                  <span className="text-brand-700">Edit →</span>
                </p>
                <p className="text-xs text-zinc-500">
                  {worker.languages.length ? worker.languages.join(", ") : "Not added"}
                  {worker.culturalKnowledge.length > 0 && ` · ${worker.culturalKnowledge.map((k) => CULTURE_TAGS[k] ?? k).join(", ")}`}
                </p>
              </Card>
            </Link>
          </>
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-md border-t border-black/10 bg-white">
        {([
          ["home", "Home"],
          ["shifts", `Shifts${eligible.length ? ` (${eligible.length})` : ""}`],
          ["wallet", "Wallet"],
        ] as const).map(([k, label]) => (
          <Link key={k} href={`/worker?tab=${k}`} className={`flex-1 py-3 text-center text-sm font-medium ${tab === k ? "text-brand-700" : "text-zinc-500"}`}>
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

function Banner({ tone, children }: { tone: "green" | "red" | "amber"; children: React.ReactNode }) {
  const c = { green: "bg-emerald-50 text-emerald-900 border-emerald-200", red: "bg-rose-50 text-rose-900 border-rose-200", amber: "bg-amber-50 text-amber-900 border-amber-200" }[tone];
  return <div className={`rounded-lg border px-3 py-2 text-sm ${c}`}>{children}</div>;
}

type ShiftView = {
  role: keyof typeof ROLE_LABELS;
  setting: keyof typeof SETTING_LABELS;
  startsAt: Date;
  endsAt: Date;
  hourlyRate: { toString(): string };
  skills: string[];
  language: string | null;
  notes: string | null;
  involvesChildren: boolean;
  facility: { name: string; suburb: string };
};

function ShiftCard({ shift, reasons, score, highlight, children }: { shift: ShiftView; reasons?: string[]; score?: number; highlight?: boolean; children?: React.ReactNode }) {
  const hours = (shift.endsAt.getTime() - shift.startsAt.getTime()) / 3_600_000;
  return (
    <Card className={highlight ? "ring-2 ring-brand-500" : ""}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{shift.facility.name}</p>
          <p className="text-xs text-zinc-500">
            {shift.facility.suburb} · {SETTING_LABELS[shift.setting]} · {ROLE_LABELS[shift.role]}
          </p>
        </div>
        {score !== undefined && <Pill tone="green">{score}% fit</Pill>}
      </div>
      <p className="mt-2 text-sm">{fmtShift(shift.startsAt, shift.endsAt)}</p>
      <p className="text-sm text-zinc-600">
        ${Number(shift.hourlyRate.toString()).toFixed(2)}/h base · {hours}h
      </p>
      {(shift.skills.length > 0 || shift.language || shift.involvesChildren) && (
        <div className="mt-2 flex flex-wrap gap-1">
          {shift.skills.map((s) => (
            <Pill key={s}>{SKILL_LABELS[s] ?? s}</Pill>
          ))}
          {shift.language && <Pill tone="blue">{shift.language} speaker wanted</Pill>}
          {shift.involvesChildren && <Pill tone="amber">Children: WWCC</Pill>}
        </div>
      )}
      {shift.notes && <p className="mt-2 text-xs text-zinc-500">{shift.notes}</p>}
      {reasons && reasons.length > 0 && <p className="mt-2 text-xs text-brand-700">Why you: {reasons.join(" · ")}</p>}
      {children && <div className="mt-3 flex gap-2">{children}</div>}
    </Card>
  );
}
