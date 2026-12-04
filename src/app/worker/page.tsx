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
import { Button, Card, ConfirmSubmit, LinkButton, Notice, Pill, Progress, SectionTitle, buttonClass } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import { acceptShift, declineShift, signOut } from "../actions";
import { redirect } from "next/navigation";
import { DistanceTag, NearMe, type NearItem } from "./NearMe";
import { AutoRefresh } from "@/components/AutoRefresh";

const MAP_TILES = process.env.MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const MAP_ATTRIBUTION = process.env.MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

export const dynamic = "force-dynamic";

type Tab = "home" | "shifts" | "wallet" | "me";

const SCREEN_LINKS: Record<string, string> = { INTERVIEW: "/worker/interview", VIDEO: "/worker/video" };

export default async function WorkerApp({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireSession("worker");
  const sp = await searchParams;
  const tab: Tab = sp.tab === "shifts" || sp.tab === "wallet" || sp.tab === "me" ? sp.tab : "home";
  const nearView = tab === "shifts" && sp.view === "near";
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
  // A shift opened from an alert goes first, then urgent shifts, then best fit.
  const focus = tab === "shifts" ? sp.focus : undefined;
  const rank = (f: (typeof feed)[number]) => (f.shift.id === focus ? 2 : f.shift.urgent ? 1 : 0);
  const eligible = feed.filter((f) => f.match).sort((a, b) => rank(b) - rank(a) || b.match!.score - a.match!.score);
  const focusGone = !!focus && !eligible.some((f) => f.shift.id === focus);
  const urgentNow = eligible.filter((f) => f.shift.urgent).slice(0, 2);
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

  // Wallet rows: the same rules as before, worked out once so they can be sorted by urgency.
  const walletRows = (Object.keys(CREDENTIAL_LABELS) as (keyof typeof CREDENTIAL_LABELS)[])
    .filter((t) => worker.credentials.some((c) => c.type === t) || ["NDIS_SCREENING", "POLICE_CHECK", "FIRST_AID", "CPR", "CODE_OF_CONDUCT"].includes(t) || (t === "VISA_WORK_RIGHTS" && worker.visaType !== "CITIZEN" && worker.visaType !== "PERMANENT_RESIDENT"))
    .map((t) => {
      // Newest first, so a renewed credential replaces the old one here.
      const c = worker.credentials.filter((x) => x.type === t).sort((x, y) => (y.expiresAt?.getTime() ?? 8.64e15) - (x.expiresAt?.getTime() ?? 8.64e15))[0];
      const days = c?.expiresAt ? daysUntil(c.expiresAt, now) : null;
      const tone = !c ? "grey" : c.status === "PENDING" ? "blue" : c.status === "REJECTED" ? "red" : days !== null && days < 0 ? "red" : days !== null && days <= 60 ? "amber" : "green";
      const label = !c ? "Missing" : c.status === "PENDING" ? "Checking" : c.status === "REJECTED" ? "Rejected" : days !== null && days < 0 ? "Expired" : days !== null && days <= 60 ? `${days} days left` : "Verified";
      return { t, c, tone, label } as const;
    });
  const urgency = { red: 0, grey: 1, amber: 2, blue: 3, green: 4 } as const;
  const needsAction = walletRows.filter((r) => r.tone !== "green").sort((a, b) => urgency[a.tone] - urgency[b.tone]);
  const verified = walletRows.filter((r) => r.tone === "green");
  const firstName = worker.name.split(" ")[0];
  const todayLabel = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: "Australia/Sydney" }).format(now);
  const best = eligible.find((f) => !f.shift.urgent);
  const title = { home: firstName ? `Hi ${firstName}` : "Today", shifts: "Shifts", wallet: "Wallet", me: "Me" }[tab];

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-canvas">
      <AutoRefresh seconds={30} />
      <header className="sticky top-0 z-10 bg-canvas/90 px-4 backdrop-blur pt-safe">
        <div className="flex items-end justify-between gap-3 pb-3 pt-3">
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-muted">{todayLabel}</p>
            <h1 className="truncate text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
          </div>
          <Link href="/worker/alerts" className="relative grid size-10 place-items-center rounded-full bg-surface text-ink" aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"}>
            <Icon name="bell" size={20} />
            {unread > 0 && <span aria-hidden="true" className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold leading-4 text-on-accent">{unread}</span>}
          </Link>
        </div>
      </header>

      <main className="flex-1 space-y-5 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-1">
        {sp.booked && <Notice tone="green">Shift booked. The facility has been told and it&apos;s in your upcoming shifts.</Notice>}
        {sp.blocked && <Notice tone="red">Couldn&apos;t book: {sp.blocked}</Notice>}
        {sp.taken && <Notice tone="amber">Sorry, someone else has just taken that shift.</Notice>}
        {focusGone && !sp.taken && <Notice tone="amber">That shift has been filled or is no longer open. Here&apos;s what else you can take.</Notice>}

        {tab === "home" && (
          <>
            {offers.length > 0 && (
              <section aria-labelledby="offers-h" className="space-y-3">
                <h2 id="offers-h" className="flex items-center gap-1.5 text-[13px] font-semibold text-accent-ink"><Icon name="star" size={15} />{offers.length === 1 ? "A facility has offered you a shift" : `${offers.length} shift offers for you`}</h2>
                {offers.map((o) => (
                  <ShiftCard key={o.id} shift={o.shift} reasons={o.reasons} highlight>
                    <form action={acceptShift}>
                      <input type="hidden" name="shiftId" value={o.shiftId} />
                      <ConfirmSubmit label="Accept" size="lg" className="w-full" title="Accept this shift?" confirmLabel="Accept shift" body={<ConfirmBody shift={o.shift} />} />
                    </form>
                    <form action={declineShift}>
                      <input type="hidden" name="shiftId" value={o.shiftId} />
                      <Button variant="secondary" size="lg" className="w-full">Decline</Button>
                    </form>
                  </ShiftCard>
                ))}
              </section>
            )}

            {!allReady && (
              <Card className="p-0">
                <div className="flex items-center gap-4 p-4">
                  <Ring done={readyDone} total={ready.length} />
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-accent-ink">Ready to work</p>
                    <h2 className="text-[17px] font-semibold leading-snug">
                      {ready.length - readyDone === 1 ? "One step until you can take shifts" : `${ready.length - readyDone} steps until you can take shifts`}
                    </h2>
                  </div>
                </div>
                <ul className="border-t border-line">
                  {ready.filter((r) => !r.done).map((r) => (
                    <li key={r.key} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink"><Icon name={READY_ICON[r.key] ?? "shield"} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-medium">{r.label}</p>
                        <p className="text-[13px] text-muted">{r.detail}</p>
                      </div>
                      {SCREEN_LINKS[r.key] ? (
                        <LinkButton href={SCREEN_LINKS[r.key]} size="sm">{r.key === "VIDEO" ? "Record" : "Start"}</LinkButton>
                      ) : worker.credentials.some((c) => c.type === r.key && c.status === "PENDING") ? (
                        <Pill tone="blue">Checking</Pill>
                      ) : WORKER_ADDABLE.includes(r.key as never) ? (
                        <LinkButton href={`/worker/checks?type=${r.key}`} size="sm" variant="secondary">Add</LinkButton>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {readyDone > 0 && (
                  <details className="group border-t border-line">
                    <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[13px] font-medium text-muted">
                      {readyDone} done
                      <Icon name="chevronRight" size={16} className="transition-transform group-open:rotate-90" />
                    </summary>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 px-4 pb-4">
                      {ready.filter((r) => r.done).map((r) => <Pill key={r.key} tone="green">{r.label}</Pill>)}
                    </div>
                  </details>
                )}
              </Card>
            )}

            {allReady && urgentNow.length > 0 && (
              <section aria-labelledby="urgent-h" className="space-y-3">
                <h2 id="urgent-h" className="flex items-center gap-1.5 text-[13px] font-semibold text-bad"><Icon name="bell" size={15} />{urgentNow.length === 1 ? "Urgent shift near you" : "Urgent shifts near you"}</h2>
                {urgentNow.map((f) => (
                  <ShiftCard key={f.shift.id} shift={f.shift} reasons={f.match!.reasons} score={f.match!.score} highlight>
                    <form action={acceptShift}>
                      <input type="hidden" name="shiftId" value={f.shift.id} />
                      <ConfirmSubmit label="Accept" size="lg" className="w-full" title="Accept this shift?" confirmLabel="Accept shift" body={<ConfirmBody shift={f.shift} />} />
                    </form>
                    <form action={declineShift}>
                      <input type="hidden" name="shiftId" value={f.shift.id} />
                      <Button variant="secondary" size="lg" className="w-full">Pass</Button>
                    </form>
                  </ShiftCard>
                ))}
              </section>
            )}

            {allReady && offers.length === 0 && best && (
              <section aria-labelledby="best-h" className="space-y-3">
                <h2 id="best-h" className="flex items-center gap-1.5 text-[13px] font-semibold text-accent-ink"><Icon name="star" size={15} />Best match for you</h2>
                <ShiftCard shift={best.shift} reasons={best.match!.reasons} score={best.match!.score} highlight>
                  <form action={acceptShift}>
                    <input type="hidden" name="shiftId" value={best.shift.id} />
                    <ConfirmSubmit label="Accept" size="lg" className="w-full" title="Accept this shift?" confirmLabel="Accept shift" body={<ConfirmBody shift={best.shift} />} />
                  </form>
                  <form action={declineShift}>
                    <input type="hidden" name="shiftId" value={best.shift.id} />
                    <Button variant="secondary" size="lg" className="w-full">Pass</Button>
                  </form>
                </ShiftCard>
              </section>
            )}

            {expiring.length > 0 && (
              <section>
                <SectionTitle>Expiring soon</SectionTitle>
                <Card className="divide-y divide-line p-0">
                  {expiring.map((c) => {
                    const booked = refresherFor(c.type);
                    const days = daysUntil(c.expiresAt!, now);
                    return (
                      <div key={c.type} className="flex items-center gap-3 px-4 py-3">
                        <span className={`grid size-9 shrink-0 place-items-center rounded-full ${days <= 14 ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}><Icon name="clock" /></span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-medium">{CREDENTIAL_LABELS[c.type]}</p>
                          <p className="text-[13px] text-muted">{booked ? `Refresher booked ${fmtDay(booked.session.startsAt)}` : `Expires in ${days} days`}</p>
                        </div>
                        {RENEWABLE[c.type] ? (
                          <LinkButton href={`/worker/refresher?type=${c.type}`} size="sm" variant={booked ? "secondary" : "primary"}>{booked ? "View" : "Book"}</LinkButton>
                        ) : (
                          <LinkButton href="/worker?tab=wallet" size="sm" variant="secondary">Renew</LinkButton>
                        )}
                      </div>
                    );
                  })}
                </Card>
              </section>
            )}

            {visa && (
              <Card>
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <h2 className="text-[15px] font-semibold">Student visa hours</h2>
                  {!onBreak && <p className="tabular text-sm"><b className="text-base">{Math.round(visa.used)}</b> <span className="text-muted">of {STUDENT_VISA_FORTNIGHT_CAP_HOURS}</span></p>}
                </div>
                {onBreak ? (
                  <p className="text-sm text-muted">You&apos;re in a scheduled course break, so the 48 hour limit doesn&apos;t apply right now.</p>
                ) : (
                  <>
                    <Progress value={visa.used} max={STUDENT_VISA_FORTNIGHT_CAP_HOURS} tone={visa.used >= 40 ? "amber" : "brand"} label="Student visa hours booked this fortnight" />
                    <p className="mt-2 text-[13px] text-muted">
                      {Math.max(0, Math.round(STUDENT_VISA_FORTNIGHT_CAP_HOURS - visa.used))} h left in the fortnight from {fmtDay(visa.from)}. We won&apos;t let you book a shift that takes you over.
                    </p>
                  </>
                )}
              </Card>
            )}

            {upskill && (
              <Card>
                <SectionTitle action={<Link href="/worker/courses" className="text-[13px] font-medium text-accent-ink">All courses</Link>}>Training</SectionTitle>
                <p className="text-sm">
                  <b className="font-semibold">{TIER_NAMES[upskill.tier]}</b> · {upskill.shifts} shift{upskill.shifts === 1 ? "" : "s"} in {upskill.settings.windowDays} days
                  {upskill.next && <span className="text-muted"> · {upskill.next.needed} more for {TIER_NAMES[upskill.next.tier]}</span>}
                </p>
                {topCourse && (
                  <Link href="/worker/courses" className="mt-3 flex items-center justify-between gap-3 rounded-control bg-accent-soft px-3 py-2.5 text-sm hover:bg-surface">
                    <span className="min-w-0">
                      <span className="block text-xs text-accent-ink">{topCourse.reason}</span>
                      <span className="font-medium">{topCourse.course.title}</span>
                    </span>
                    <Pill tone={upskill.price(topCourse.course).cents === 0 ? "green" : "grey"}>{upskill.price(topCourse.course).label}</Pill>
                  </Link>
                )}
              </Card>
            )}

            <section>
              <SectionTitle action={allReady && eligible.length > 0 ? <Link href="/worker?tab=shifts" className="text-[13px] font-medium text-accent-ink">Find shifts</Link> : undefined}>Upcoming shifts</SectionTitle>
              {upcoming.length === 0 ? (
                <Card className="text-center">
                  <p className="text-sm text-muted">Nothing booked yet.</p>
                </Card>
              ) : (
                <Card className="divide-y divide-line p-0">
                  {upcoming.map((b) => (
                    <div key={b.id} className="flex items-center gap-3 px-4 py-3">
                      <DateTile d={b.shift.startsAt} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-medium">{b.shift.facility.name}</p>
                        <p className="text-[13px] text-muted">{fmtShift(b.shift.startsAt, b.shift.endsAt)}</p>
                      </div>
                      <Pill tone="green">Booked</Pill>
                    </div>
                  ))}
                </Card>
              )}
            </section>
          </>
        )}

        {tab === "shifts" && (
          <nav aria-label="Sort shifts" className="grid grid-cols-2 gap-1 rounded-control bg-surface p-1">
            {([["Best match", "/worker?tab=shifts", !nearView, "star"], ["Near me", "/worker?tab=shifts&view=near", nearView, "map"]] as const).map(([label, href, on, icon]) => (
              <Link key={label} href={href} aria-current={on ? "page" : undefined} className={`flex h-9 items-center justify-center gap-1.5 rounded-[6px] text-[13px] font-semibold transition-colors ${on ? "bg-raised text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
                <Icon name={icon} size={16} />{label}
              </Link>
            ))}
          </nav>
        )}

        {nearView && (
          <NearMe
            home={{ lat: worker.lat, lng: worker.lng, label: worker.suburb || "your suburb", source: "home" }}
            tileUrl={MAP_TILES}
            attribution={MAP_ATTRIBUTION}
            items={feed.map((f): NearItem => ({ id: f.shift.id, facilityId: f.shift.facilityId, name: f.shift.facility.name, lat: f.shift.facility.lat, lng: f.shift.facility.lng, canTake: !!f.match }))}
            cards={Object.fromEntries(feed.map((f) => [f.shift.id, f.match ? (
              <ShiftCard shift={f.shift} reasons={f.match.reasons} score={f.match.score} near>
                <form action={acceptShift}>
                  <input type="hidden" name="shiftId" value={f.shift.id} />
                  <ConfirmSubmit label="Accept" size="lg" className="w-full" title="Accept this shift?" confirmLabel="Accept shift" body={<ConfirmBody shift={f.shift} />} />
                </form>
                <form action={declineShift}>
                  <input type="hidden" name="shiftId" value={f.shift.id} />
                  <Button variant="secondary" size="lg" className="w-full">Pass</Button>
                </form>
              </ShiftCard>
            ) : (
              <div className="rounded-card border border-line bg-raised px-4 py-3">
                <p className="text-sm font-medium">{f.shift.facility.name}</p>
                <p className="text-[13px] text-muted"><DistanceTag lat={f.shift.facility.lat} lng={f.shift.facility.lng} /> · {f.shift.facility.suburb} · {fmtShift(f.shift.startsAt, f.shift.endsAt)}</p>
                <p className="mt-1 flex items-start gap-1.5 text-[13px] text-warn"><Icon name="info" size={15} className="mt-px shrink-0" />{f.blockers.map((b) => b.message).join("; ")}</p>
              </div>
            )]))}
          />
        )}

        {tab === "shifts" && !nearView && (
          <>
            {eligible.length === 0 && (
              <Card className="text-center"><p className="py-4 text-sm text-muted">{allReady ? "No shifts you can take right now. We'll let you know when one comes up." : "Finish your Ready to work steps to see shifts here."}</p></Card>
            )}
            <div className="space-y-3">
              {eligible.map(({ shift, match }) => (
                <ShiftCard key={shift.id} shift={shift} reasons={match!.reasons} score={match!.score} highlight={shift.id === focus}>
                  <form action={acceptShift}>
                    <input type="hidden" name="shiftId" value={shift.id} />
                    <ConfirmSubmit label="Accept" size="lg" className="w-full" title="Accept this shift?" confirmLabel="Accept shift" body={<ConfirmBody shift={shift} />} />
                  </form>
                  <form action={declineShift}>
                    <input type="hidden" name="shiftId" value={shift.id} />
                    <Button variant="secondary" size="lg" className="w-full">Pass</Button>
                  </form>
                </ShiftCard>
              ))}
            </div>
            {hidden.length > 0 && (
              <details className="group rounded-card border border-line bg-raised">
                <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">
                  {hidden.length} {hidden.length === 1 ? "shift" : "shifts"} you can&apos;t take yet
                  <Icon name="chevronRight" size={16} className="text-muted transition-transform group-open:rotate-90" />
                </summary>
                <ul className="divide-y divide-line border-t border-line">
                  {hidden.map(({ shift, blockers }) => (
                    <li key={shift.id} className="px-4 py-3">
                      <p className="text-sm font-medium">{shift.facility.name}</p>
                      <p className="text-[13px] text-muted">{fmtShift(shift.startsAt, shift.endsAt)}</p>
                      <p className="mt-1 flex items-start gap-1.5 text-[13px] text-warn"><Icon name="info" size={15} className="mt-px" />{blockers.map((b) => b.message).join("; ")}</p>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}

        {tab === "wallet" && (
          <>
            {needsAction.length > 0 && (
              <section>
                <SectionTitle>Needs your attention</SectionTitle>
                <Card className="divide-y divide-line p-0">
                  {needsAction.map((r) => <CredentialRow key={r.t} r={r} refresher={refresherFor(r.t)} />)}
                </Card>
              </section>
            )}
            <section>
              <SectionTitle>{needsAction.length ? "Verified" : "All verified"}</SectionTitle>
              <Card className="divide-y divide-line p-0">
                {verified.length === 0 ? <p className="px-4 py-3 text-sm text-muted">Nothing verified yet.</p> : verified.map((r) => <CredentialRow key={r.t} r={r} refresher={refresherFor(r.t)} />)}
              </Card>
            </section>

            <section>
              <SectionTitle>Trainer-verified skills</SectionTitle>
              <Card className="divide-y divide-line p-0">
                {worker.badges.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-muted">Your trainers add badges as they sign off practical skills.</p>
                ) : (
                  worker.badges.map((b) => (
                    <div key={b.id} className="flex gap-3 px-4 py-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink"><Icon name="award" /></span>
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium">{b.label}</p>
                        <p className="text-[13px] text-muted">{b.trainerName} · {fmtDay(b.verifiedAt)}</p>
                        {b.evidence && <p className="mt-0.5 text-[13px] text-muted">{b.evidence}</p>}
                      </div>
                    </div>
                  ))
                )}
              </Card>
            </section>
          </>
        )}

        {tab === "me" && (
          <>
            <section>
              <SectionTitle>Screening</SectionTitle>
              <Card className="divide-y divide-line p-0">
                <MeLink href="/worker/interview" icon="message" label="AI screening interview" status={<Pill tone={worker.interviewDone ? "green" : "grey"}>{worker.interviewDone ? "Done" : "To do"}</Pill>} />
                <MeLink href="/worker/video" icon="video" label="Video intro" status={<Pill tone={worker.videoIntroDone ? "green" : "grey"}>{worker.videoIntroDone ? "Recorded" : "To do"}</Pill>} />
                <MeLink
                  href="/worker/reference"
                  icon="file"
                  label="Placement reference"
                  status={
                    <Pill tone={refs.some((r) => r.status === "SUBMITTED") ? "green" : refs.length ? "blue" : "grey"}>
                      {refs.some((r) => r.status === "SUBMITTED") ? "Received" : refs.length ? "Requested" : "Ask your supervisor"}
                    </Pill>
                  }
                />
              </Card>
            </section>
            <section>
              <SectionTitle>Qualifications</SectionTitle>
              <Card>
                <p className="text-[15px] font-medium">{worker.cohort?.course}</p>
                <p className="mt-0.5 text-[13px] text-muted">
                  {worker.unitsCompleted.length} units completed · {worker.placementHours} placement hours · from your student record
                </p>
              </Card>
            </section>
            <section>
              <SectionTitle>About you</SectionTitle>
              <Card className="divide-y divide-line p-0">
                <MeLink
                  href="/worker/profile"
                  icon="globe"
                  label="Languages and cultural knowledge"
                  detail={`${worker.languages.length ? worker.languages.join(", ") : "Not added"}${worker.culturalKnowledge.length > 0 ? ` · ${worker.culturalKnowledge.map((k) => CULTURE_TAGS[k] ?? k).join(", ")}` : ""}`}
                />
                <MeLink href="/worker/alerts" icon="bell" label="Alerts" detail={unread ? `${unread} unread` : "All read"} />
                <MeLink href="/worker/privacy" icon="shield" label="Your privacy" detail={worker.privacyConsentAt ? `Agreed ${fmtDay(worker.privacyConsentAt)}` : undefined} />
              </Card>
            </section>
            <form action={signOut}>
              <Button variant="secondary" size="lg" className="w-full">{session.via === "member" ? "Sign out" : "Switch user"}</Button>
            </form>
          </>
        )}
      </main>

      <nav aria-label="Worker app" className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md border-t border-line bg-canvas/90 backdrop-blur pb-safe">
        <div className="grid grid-cols-4">
          {([
            ["home", "Today", "home"],
            ["shifts", "Shifts", "calendar"],
            ["wallet", "Wallet", "wallet"],
            ["me", "Me", "user"],
          ] as const).map(([k, label, icon]) => {
            const badge = k === "shifts" ? eligible.length : k === "wallet" ? needsAction.filter((r) => r.tone === "red" || r.tone === "amber").length : 0;
            return (
              <Link key={k} href={`/worker?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${tab === k ? "text-accent-ink" : "text-muted"}`}>
                <Icon name={icon} size={24} />
                {label}
                {badge > 0 && <span className="absolute left-1/2 top-1.5 ml-2 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] leading-4 text-on-accent">{badge}<span className="sr-only"> {k === "shifts" ? "shifts" : "to check"}</span></span>}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

const READY_ICON: Record<string, IconName> = { INTERVIEW: "message", VIDEO: "video", PLACEMENT: "clock" };

function Ring({ done, total }: { done: number; total: number }) {
  const r = 24;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 60 60" className="size-[60px] shrink-0" role="img" aria-label={`${done} of ${total} done`}>
      <circle cx="30" cy="30" r={r} fill="none" stroke="var(--cm-surface)" strokeWidth="6" />
      <circle cx="30" cy="30" r={r} fill="none" stroke="var(--cm-accent)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(c * done) / total} ${c}`} transform="rotate(-90 30 30)" />
      <text x="30" y="35" textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--cm-ink)">{done}/{total}</text>
    </svg>
  );
}

function DateTile({ d }: { d: Date }) {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", { ...o, timeZone: "Australia/Sydney" }).format(d);
  return (
    <span className="grid w-11 shrink-0 rounded-control bg-surface py-1 text-center leading-tight" aria-hidden="true">
      <span className="text-[11px] font-semibold text-bad">{f({ weekday: "short" })}</span>
      <span className="tabular text-[17px] font-semibold">{f({ day: "numeric" })}</span>
    </span>
  );
}

function MeLink({ href, icon, label, detail, status }: { href: string; icon: IconName; label: string; detail?: string; status?: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface">
      <Icon name={icon} className="text-muted" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        {detail && <span className="block truncate text-[13px] text-muted">{detail}</span>}
      </span>
      {status}
      <Icon name="chevronRight" size={16} className="text-faint" />
    </Link>
  );
}

type WalletRow = { t: keyof typeof CREDENTIAL_LABELS; c?: { number: string | null; expiresAt: Date | null; status: string; verifiedBy: string | null; reviewNote: string | null }; tone: "grey" | "blue" | "red" | "amber" | "green"; label: string };

function CredentialRow({ r, refresher }: { r: WalletRow; refresher?: { session: { startsAt: Date } } }) {
  const { t, c, tone, label } = r;
  const canAdd = WORKER_ADDABLE.includes(t) && (!c || c.status === "REJECTED" || tone === "amber" || tone === "red");
  const canRenew = RENEWABLE[t] && (tone === "amber" || tone === "red" || !c);
  return (
    <div className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-medium">{CREDENTIAL_LABELS[t]}</p>
          <p className="text-[13px] text-muted">
            {c?.number ? `${c.number} · ` : ""}
            {c?.expiresAt ? `Expires ${fmtDay(c.expiresAt)}` : !c ? "Not added yet" : c.status === "VERIFIED" ? "No expiry" : c.status === "PENDING" ? "Sent for checking" : "Not accepted"}
            {c?.verifiedBy ? ` · ${c.verifiedBy}` : ""}
          </p>
          {c?.status === "REJECTED" && c.reviewNote && <p className="mt-1 text-[13px] text-warn">{c.reviewNote}</p>}
        </div>
        <Pill tone={tone} className="mt-1">{label}</Pill>
      </div>
      {(canAdd || canRenew) && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {canAdd && <Link href={`/worker/checks?type=${t}`} className={buttonClass("secondary", "sm")}>{c ? "Add the new one" : "Add it"}</Link>}
          {canRenew && (
            <Link href={`/worker/refresher?type=${t}`} className={buttonClass(refresher ? "secondary" : "primary", "sm")}>
              {refresher ? `Refresher booked ${fmtDay(refresher.session.startsAt)}` : "Book a course with the RTO"}
            </Link>
          )}
        </div>
      )}
    </div>
  );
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
  urgent?: boolean;
  facility: { name: string; suburb: string; lat: number; lng: number };
};

function ConfirmBody({ shift }: { shift: ShiftView }) {
  const hours = (shift.endsAt.getTime() - shift.startsAt.getTime()) / 3_600_000;
  return (
    <>
      <span className="block font-medium text-ink">{shift.facility.name}, {shift.facility.suburb}</span>
      <span className="block">{fmtShift(shift.startsAt, shift.endsAt)} · {hours} h · ${Number(shift.hourlyRate.toString()).toFixed(2)}/h base</span>
      <span className="mt-2 block">The facility is told straight away. If you can no longer go, tell them as early as you can.</span>
    </>
  );
}

function ShiftCard({ shift, reasons, score, highlight, near, children }: { shift: ShiftView; reasons?: string[]; score?: number; highlight?: boolean; near?: boolean; children?: React.ReactNode }) {
  const hours = (shift.endsAt.getTime() - shift.startsAt.getTime()) / 3_600_000;
  return (
    <Card as="article" className={highlight ? "border-line-strong shadow-pop" : ""}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[17px] font-semibold leading-snug">{shift.facility.name}</h3>
          <p className="text-[13px] text-muted">
            {near && <><DistanceTag lat={shift.facility.lat} lng={shift.facility.lng} /> · </>}{shift.facility.suburb} · {SETTING_LABELS[shift.setting]} · {ROLE_LABELS[shift.role]}
          </p>
        </div>
        {score !== undefined && <span className="tabular shrink-0 text-sm font-semibold text-accent-ink">{score}% fit</span>}
      </div>
      <p className="mt-3 text-[15px] font-medium">{fmtShift(shift.startsAt, shift.endsAt)}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {shift.urgent && <Pill tone="red">Urgent · first to accept</Pill>}
        <Pill>${Number(shift.hourlyRate.toString()).toFixed(2)}/h base</Pill>
        <Pill>{hours} h</Pill>
        {shift.skills.map((s) => (
          <Pill key={s}>{SKILL_LABELS[s] ?? s}</Pill>
        ))}
        {shift.language && <Pill>{shift.language} speaker wanted</Pill>}
        {shift.involvesChildren && <Pill>Children: WWCC</Pill>}
      </div>
      {shift.notes && <p className="mt-2 text-[13px] text-muted">{shift.notes}</p>}
      {reasons && reasons.length > 0 && <p className="mt-3 text-[13px] text-muted"><span className="font-medium text-ink">Why you:</span> {reasons.join(" · ")}</p>}
      {children && <div className="mt-4 grid grid-cols-2 gap-2">{children}</div>}
    </Card>
  );
}
