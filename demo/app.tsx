/**
 * CareMatch clickable demo. Same compliance, matching and scoring code as the real app
 * (imported from src/lib), with the database replaced by an in-browser store.
 */
import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CREDENTIAL_LABELS, ROLE_LABELS, SETTING_LABELS, STUDENT_VISA_FORTNIGHT_CAP_HOURS, checkEligibility, expiringSoon,
  fortnightsTouching, hoursWithin, inBreak, isValidFor, readiness, requiredCredentials, type Role,
} from "../src/lib/compliance";
import { SKILL_LABELS, scoreWorker, shortlist } from "../src/lib/matching";
import {
  BAND_LABELS, QUESTIONS, SAMPLE_ANSWERS, SAMPLE_TRANSCRIPTS, TAG_LABELS, VIDEO_PROMPTS, VIDEO_TAG_LABELS, interviewBand, interviewScore,
  type Band, type InterviewResult, type InterviewRole, type VideoResult,
} from "../src/lib/ai/rubric";
import { stubProvider } from "../src/lib/ai/stub";
import { daysUntil, fmtDay, fmtShift, parseSydneyLocal, sydneyAt } from "../src/lib/time";
import { clearDb, freshDb, loadDb, saveDb, toMatchShift, toMatchWorker, uid, type Db, type Shift, type Worker } from "./store";
import { CULTURE_TAGS, LANGUAGES } from "../src/lib/matching";
import { RENEWABLE } from "../src/lib/alerts";
import type { CredentialType } from "../src/lib/compliance";
import {
  BadgeBlock, FacilityResidents, ProfileEdit, ReferenceBlock, ReferenceRequest, RefresherFlow, RtoBadges, RtoReferences, RtoRefreshers,
  SupervisorForm, WorkerAlerts, bookedRefresher, unreadCount,
} from "./m3";
import { AddCheck, OpsConsole, RtoImportTabs, RtoOutcomes, addableFor, openTask, queueSize } from "./m4";
import { reviewReason } from "../src/lib/ai/rubric";
import { RtoCourses, TrainingNudge, WorkerCourses } from "./m5";

type Who = { kind: "home" } | { kind: "worker"; id: string } | { kind: "facility"; id: string } | { kind: "rto" } | { kind: "ops" } | { kind: "supervisor"; refId: string };
type Ctx = { db: Db; update: (fn: (d: Db) => void) => void; go: (w: Who) => void };

import { Banner, Btn, Card, Icon, PageHeader, Pill, Progress, StaffFrame, Title, tones, type IconName, type StaffNavItem } from "./ui";

const STAGES = [["ENROLLED", "Enrolled"], ["PLACEMENT", "On placement"], ["JOB_READY", "Job ready"], ["ACTIVE", "Active"], ["EMPLOYED", "Employed"]] as const;
const stageLabel = (s: string) => STAGES.find(([k]) => k === s)?.[1] ?? s;

// ---------- App ----------
function App() {
  const [db, setDb] = useState<Db>(() => loadDb());
  const [who, setWho] = useState<Who>(() => {
    try {
      const h = location.hash.slice(1);
      if (h === "rto") return { kind: "rto" };
      if (h === "ops") return { kind: "ops" };
    } catch { /* ignore */ }
    return { kind: "home" };
  });
  const update = (fn: (d: Db) => void) =>
    setDb((prev) => {
      const next = structuredClone(prev);
      fn(next);
      saveDb(next);
      return next;
    });
  const ctx: Ctx = { db, update, go: (w) => { setWho(w); window.scrollTo(0, 0); } };
  const reset = () => { clearDb(); setDb(freshDb()); setWho({ kind: "home" }); };

  return (
    <div className="min-h-screen">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-ink px-4 py-2 text-xs text-canvas">
        <span>CareMatch clickable demo · fictional sample data · changes stay in this browser</span>
        <span className="flex gap-3">
          {who.kind !== "home" && <button className="underline" onClick={() => ctx.go({ kind: "home" })}>Switch user</button>}
          <button className="underline" onClick={reset}>Reset demo</button>
        </span>
      </div>
      {who.kind === "home" && <Home {...ctx} />}
      {who.kind === "worker" && <WorkerApp {...ctx} workerId={who.id} />}
      {who.kind === "facility" && <FacilityApp {...ctx} facilityId={who.id} />}
      {who.kind === "rto" && <RtoConsole {...ctx} />}
      {who.kind === "ops" && <OpsConsole db={db} update={update} onSwitch={() => ctx.go({ kind: "home" })} />}
      {who.kind === "supervisor" && <SupervisorForm db={db} update={update} refId={who.refId} done={() => ctx.go({ kind: "rto" })} />}
    </div>
  );
}

function Home({ db, go }: Ctx) {
  const workers = [...db.workers].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <p className="text-sm font-semibold text-accent-ink">Pilot demo · Western Sydney</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight">CareMatch</h1>
      <p className="mt-2 max-w-2xl text-muted">Trained by us, verified once, ready for every shift. Pick who you want to be. Try offering a shift as Banksia Gardens, then accept it as that worker.</p>
      <div className="mt-8 grid gap-6 md:grid-cols-3">
        <Card>
          <h2 className="font-semibold">Worker app</h2>
          <p className="mb-3 text-sm text-muted">The phone app for students and graduates.</p>
          {workers.map((w) => (
            <button key={w.id} onClick={() => go({ kind: "worker", id: w.id })} className="flex w-full justify-between rounded-control px-2 py-1.5 text-left text-sm hover:bg-accent-soft">
              <span>{w.name}</span>
              <span className="text-xs text-muted">{stageLabel(w.stage)}{w.visaType === "STUDENT" ? " · visa" : ""}</span>
            </button>
          ))}
        </Card>
        <Card>
          <h2 className="font-semibold">Facility portal</h2>
          <p className="mb-3 text-sm text-muted">Post shifts, see a compliant shortlist, book.</p>
          {db.facilities.map((f) => (
            <button key={f.id} onClick={() => go({ kind: "facility", id: f.id })} className="flex w-full justify-between rounded-control px-2 py-1.5 text-left text-sm hover:bg-accent-soft">
              <span>{f.name}</span>
              <span className="text-xs text-muted">{SETTING_LABELS[f.setting]}</span>
            </button>
          ))}
        </Card>
        <Card>
          <h2 className="font-semibold">RTO console</h2>
          <p className="mb-3 text-sm text-muted">Cohort pipeline and readiness for every student.</p>
          <Btn className="w-full" onClick={() => go({ kind: "rto" })}>Open as RTO admin</Btn>
          <h2 className="mt-6 font-semibold">CareMatch ops</h2>
          <p className="mb-3 text-sm text-muted">Verify checks and review flagged interviews and videos.</p>
          <Btn variant="secondary" className="w-full" onClick={() => go({ kind: "ops" })}>Open the review queue ({queueSize(db)})</Btn>
        </Card>
      </div>
    </main>
  );
}

// ---------- Worker ----------
type MainTab = "home" | "shifts" | "wallet" | "me";
const MAIN_TABS: WTab[] = ["home", "shifts", "wallet", "me"];
const TAB_LABELS: Record<MainTab, string> = { home: "Today", shifts: "Shifts", wallet: "Wallet", me: "Me" };
type WTab = MainTab | "interview" | "video" | "alerts" | "refresher" | "profile" | "reference" | "check" | "courses";
const SUB_TITLES: Partial<Record<WTab, string>> = { interview: "Screening interview", video: "Video intro", alerts: "Alerts", profile: "Languages and cultural knowledge", reference: "Placement reference", courses: "Courses" };

function WorkerApp({ db, update, go, workerId }: Ctx & { workerId: string }) {
  const switchUser = () => go({ kind: "home" });
  const [tab, setTabRaw] = useState<WTab>("home");
  const [backTo, setBackTo] = useState<MainTab>("home");
  const setTab = (t: WTab) => { if (MAIN_TABS.includes(tab) && !MAIN_TABS.includes(t)) setBackTo(tab as MainTab); setTabRaw(t); };
  const [refType, setRefType] = useState<CredentialType>("CPR");
  const openRefresher = (t: CredentialType) => { setRefType(t); setTab("refresher"); };
  const [checkType, setCheckType] = useState<CredentialType>("WWCC");
  const openCheck = (t: CredentialType) => { setCheckType(t); setTab("check"); };
  const [flash, setFlash] = useState<{ tone: "green" | "red" | "amber"; text: string } | null>(null);
  const w = db.workers.find((x) => x.id === workerId)!;
  const now = new Date();
  const mw = toMatchWorker(db, w, null, now);
  const ready = readiness({ ...mw, interviewDone: w.interviewDone, videoIntroDone: w.videoIntroDone, placementHours: w.placementHours }, now);
  const readyDone = ready.filter((r) => r.done).length;
  const expiring = expiringSoon(w.credentials, now);
  const shiftOf = (id: string) => db.shifts.find((s) => s.id === id)!;
  const offers = db.bookings.filter((b) => b.workerId === w.id && b.status === "OFFERED");
  const upcoming = db.bookings.filter((b) => b.workerId === w.id && b.status === "ACCEPTED" && shiftOf(b.shiftId).startsAt > now);
  const open = db.shifts.filter((s) => s.status === "OPEN" && s.startsAt > now && !db.bookings.some((b) => b.shiftId === s.id && b.workerId === w.id));
  const feed = open.map((s) => {
    const wh = toMatchWorker(db, w, s.facilityId, now);
    const ms = toMatchShift(db, s);
    const blockers = checkEligibility(wh, ms);
    return { s, blockers, match: blockers.length ? null : scoreWorker(wh, ms, now) };
  });
  const eligible = feed.filter((f) => f.match).sort((a, b) => b.match!.score - a.match!.score);
  const hidden = feed.filter((f) => !f.match);
  let visa: { used: number; from: Date } | null = null;
  if (w.visaType === "STUDENT") {
    for (const f of fortnightsTouching(now, new Date(now.getTime() + 60_000))) {
      const used = hoursWithin(mw.acceptedShifts, f.start, f.end);
      if (!visa || used > visa.used) visa = { used, from: f.start };
    }
  }

  function accept(shiftId: string) {
    const s = shiftOf(shiftId);
    const blockers = checkEligibility(toMatchWorker(db, w, s.facilityId), toMatchShift(db, s));
    if (blockers.length) return setFlash({ tone: "red", text: `Couldn't book: ${blockers[0].message}` });
    const m = scoreWorker(toMatchWorker(db, w, s.facilityId), toMatchShift(db, s), new Date());
    update((d) => {
      const offer = d.bookings.find((b) => b.shiftId === shiftId && b.workerId === w.id && b.status === "OFFERED");
      if (offer) offer.status = "ACCEPTED";
      else d.bookings.push({ id: uid(), shiftId, workerId: w.id, status: "ACCEPTED", matchScore: m.score, reasons: m.reasons });
      d.shifts.find((x) => x.id === shiftId)!.status = "BOOKED";
    });
    setFlash({ tone: "green", text: "Shift booked. The facility has been told." });
    setTab("home");
  }
  function decline(shiftId: string) {
    update((d) => {
      const offer = d.bookings.find((b) => b.shiftId === shiftId && b.workerId === w.id && b.status === "OFFERED");
      if (offer) { offer.status = "DECLINED"; d.shifts.find((x) => x.id === shiftId)!.status = "OPEN"; }
      else d.bookings.push({ id: uid(), shiftId, workerId: w.id, status: "DECLINED", matchScore: 0, reasons: [] });
    });
  }

  const shiftCard = (s: Shift, extra: { reasons?: string[]; score?: number; highlight?: boolean; actions?: React.ReactNode }) => {
    const f = db.facilities.find((x) => x.id === s.facilityId)!;
    return (
      <Card key={s.id} className={extra.highlight ? "ring-2 ring-accent" : ""}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-semibold">{f.name}</p>
            <p className="text-xs text-muted">{f.suburb} · {SETTING_LABELS[s.setting]} · {ROLE_LABELS[s.role]}</p>
          </div>
          {extra.score !== undefined && <Pill tone="green">{extra.score}% fit</Pill>}
        </div>
        <p className="mt-2 text-sm">{fmtShift(s.startsAt, s.endsAt)}</p>
        <p className="text-sm text-muted">${s.hourlyRate.toFixed(2)}/h base · {(s.endsAt.getTime() - s.startsAt.getTime()) / 3_600_000}h</p>
        <div className="mt-2 flex flex-wrap gap-1">
          {s.skills.map((k) => <Pill key={k}>{SKILL_LABELS[k] ?? k}</Pill>)}
          {s.language && <Pill tone="blue">{s.language} speaker wanted</Pill>}
          {s.involvesChildren && <Pill tone="amber">Children: WWCC</Pill>}
        </div>
        {s.notes && <p className="mt-2 text-xs text-muted">{s.notes}</p>}
        {extra.reasons && extra.reasons.length > 0 && <p className="mt-2 text-xs text-accent-ink">Why you: {extra.reasons.join(" · ")}</p>}
        {extra.actions && <div className="mt-3 flex gap-2">{extra.actions}</div>}
      </Card>
    );
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-canvas">
      {!MAIN_TABS.includes(tab) ? (
        <header className="sticky top-0 z-10 border-b border-line bg-canvas/90 backdrop-blur">
          <div className="flex h-11 items-center px-2">
            <button onClick={() => { setTab(backTo); setFlash(null); }} className="flex h-11 items-center gap-0.5 rounded-control pl-1 pr-3 text-[15px] font-medium text-accent-ink">
              <Icon name="chevronLeft" size={22} />
              {TAB_LABELS[backTo]}
            </button>
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-10 bg-canvas/90 px-4 backdrop-blur">
          <div className="flex items-end justify-between gap-3 pb-3 pt-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-muted">{new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: "Australia/Sydney" }).format(now)}</p>
              <h1 className="truncate text-[28px] font-bold leading-tight tracking-tight">{tab === "home" ? `Hi ${w.name.split(" ")[0]}` : TAB_LABELS[tab as MainTab]}</h1>
            </div>
            <button onClick={() => setTab("alerts")} className="relative grid size-10 place-items-center rounded-full bg-surface text-ink" aria-label={unreadCount(db, w.id) ? `Alerts, ${unreadCount(db, w.id)} unread` : "Alerts"}>
              <Icon name="bell" size={20} />
              {unreadCount(db, w.id) > 0 && <span aria-hidden="true" className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold leading-4 text-on-accent">{unreadCount(db, w.id)}</span>}
            </button>
          </div>
        </header>
      )}
      <main className="flex-1 space-y-5 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-1">
        {!MAIN_TABS.includes(tab) && <h1 className="pt-2 text-[28px] font-bold leading-tight tracking-tight">{tab === "refresher" ? `${CREDENTIAL_LABELS[refType]} refresher` : tab === "check" ? `Add ${CREDENTIAL_LABELS[checkType]}` : SUB_TITLES[tab]}</h1>}
        {flash && <Banner tone={flash.tone}>{flash.text}</Banner>}
        {tab === "home" && (
          <>
            {readyDone < ready.length && (
              <Card>
                <Title>Ready to work</Title>
                <p className="mb-2 text-sm text-muted">{readyDone} of {ready.length} done. Finish these to start taking shifts.</p>
                <Progress value={readyDone} max={ready.length} />
                <ul className="mt-3 space-y-2">
                  {ready.map((r) => (
                    <li key={r.key} className="flex gap-2 text-sm">
                      <Icon name={r.done ? "checkCircle" : "circle"} size={18} className={`mt-px shrink-0 ${r.done ? "text-ok" : "text-faint"}`} />
                      <div>
                        {!r.done && (r.key === "INTERVIEW" || r.key === "VIDEO") ? (
                          <button className="font-medium text-accent-ink underline" onClick={() => setTab(r.key === "INTERVIEW" ? "interview" : "video")}>{r.label} →</button>
                        ) : (
                          <p className={r.done ? "text-muted" : "font-medium"}>{r.label}</p>
                        )}
                        {!r.done && <p className="text-xs text-muted">{r.detail}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            {expiring.length > 0 && (
              <Card className="border-warn/30 bg-warn-soft">
                <Title>Expiring soon</Title>
                {expiring.map((c) => {
                  const booked = bookedRefresher(db, w.id, c.type);
                  return (
                    <div key={c.type} className="flex items-center justify-between gap-2 py-1 text-sm">
                      <span><b>{CREDENTIAL_LABELS[c.type]}</b> expires in {daysUntil(c.expiresAt!, now)} days{booked && <span className="block text-xs text-ok">Refresher booked {fmtDay(booked.s.startsAt)}</span>}</span>
                      {RENEWABLE[c.type] ? <Btn className="whitespace-nowrap px-2 py-1 text-xs" onClick={() => openRefresher(c.type)}>{booked ? "View booking" : "Book refresher"}</Btn> : <button className="text-xs font-semibold text-accent-ink" onClick={() => setTab("wallet")}>Renew →</button>}
                    </div>
                  );
                })}
              </Card>
            )}
            {visa && (
              <Card>
                <Title>Student visa hours</Title>
                {inBreak(mw, now) ? <p className="text-sm text-muted">You&apos;re in a course break, so the 48 hour limit doesn&apos;t apply right now.</p> : (
                  <>
                    <p className="mb-2 text-sm"><b>{Math.round(visa.used)}</b> of {STUDENT_VISA_FORTNIGHT_CAP_HOURS} hours booked in the fortnight from {fmtDay(visa.from)}</p>
                    <Progress value={visa.used} max={48} tone={visa.used >= 40 ? "amber" : "brand"} />
                    <p className="mt-2 text-xs text-muted">We won&apos;t let you book a shift that takes you over the limit.</p>
                  </>
                )}
              </Card>
            )}
            <TrainingNudge db={db} w={w} open={() => setTab("courses")} />
            {offers.length > 0 && (
              <section className="space-y-3">
                <Title>Shift offers for you</Title>
                {offers.map((o) => shiftCard(shiftOf(o.shiftId), {
                  reasons: o.reasons, highlight: true,
                  actions: <><Btn className="flex-1" onClick={() => accept(o.shiftId)}>Accept</Btn><Btn variant="secondary" className="flex-1" onClick={() => decline(o.shiftId)}>Decline</Btn></>,
                }))}
              </section>
            )}
            <section className="space-y-3">
              <Title>Upcoming shifts</Title>
              {upcoming.length === 0 ? <Card><p className="text-sm text-muted">Nothing booked yet.</p></Card> : upcoming.map((b) => shiftCard(shiftOf(b.shiftId), { actions: <Pill tone="green">Booked</Pill> }))}
            </section>
          </>
        )}
        {tab === "shifts" && (
          <>
            <Title>Shifts for you</Title>
            {eligible.length === 0 && <Card><p className="text-sm text-muted">No shifts you can take right now.</p></Card>}
            <div className="space-y-3">
              {eligible.map(({ s, match }) => shiftCard(s, {
                reasons: match!.reasons, score: match!.score,
                actions: <><Btn className="flex-1" onClick={() => accept(s.id)}>Accept</Btn><Btn variant="secondary" className="flex-1" onClick={() => decline(s.id)}>Pass</Btn></>,
              }))}
            </div>
            {hidden.length > 0 && (
              <Card>
                <Title>{hidden.length} shifts you can&apos;t take yet</Title>
                <ul className="space-y-2 text-sm">
                  {hidden.map(({ s, blockers }) => (
                    <li key={s.id}>
                      <p className="font-medium">{db.facilities.find((f) => f.id === s.facilityId)!.name} · {fmtShift(s.startsAt, s.endsAt)}</p>
                      <p className="text-xs text-bad">{blockers.map((b) => b.message).join("; ")}</p>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}
        {tab === "me" && <MeTab db={db} w={w} goto={setTab} switchUser={switchUser} />}
        {tab === "wallet" && <Wallet db={db} w={w} now={now} goto={setTab} openRefresher={openRefresher} openCheck={openCheck} />}
        {tab === "courses" && <WorkerCourses db={db} update={update} w={w} openRefresher={openRefresher} />}
        {tab === "check" && <AddCheck update={update} w={w} type={checkType} done={() => setTab("wallet")} />}
        {tab === "alerts" && <WorkerAlerts db={db} update={update} w={w} />}
        {tab === "refresher" && <RefresherFlow db={db} update={update} w={w} type={refType} />}
        {tab === "profile" && <ProfileEdit update={update} w={w} />}
        {tab === "reference" && <ReferenceRequest db={db} update={update} w={w} />}
        {tab === "interview" && <InterviewFlow db={db} update={update} w={w} />}
        {tab === "video" && <VideoFlow db={db} update={update} w={w} />}
      </main>
      {MAIN_TABS.includes(tab) && (
        <nav aria-label="Worker app" className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md border-t border-line bg-canvas/90 backdrop-blur pb-safe">
          <div className="grid grid-cols-4">
            {([["home", "home"], ["shifts", "calendar"], ["wallet", "wallet"], ["me", "user"]] as const).map(([k, icon]) => {
              const badge = k === "shifts" ? eligible.length : 0;
              return (
                <button key={k} onClick={() => { setTab(k); setFlash(null); window.scrollTo(0, 0); }} aria-current={tab === k ? "page" : undefined} className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${tab === k ? "text-accent-ink" : "text-muted"}`}>
                  <Icon name={icon} size={24} />
                  {TAB_LABELS[k]}
                  {badge > 0 && <span className="absolute left-1/2 top-1.5 ml-2 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] leading-4 text-on-accent">{badge}</span>}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}

function MeRow({ icon, label, detail, status, onClick }: { icon: IconName; label: string; detail?: string; status?: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface">
      <Icon name={icon} className="shrink-0 text-muted" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        {detail && <span className="block truncate text-[13px] text-muted">{detail}</span>}
      </span>
      {status}
      <Icon name="chevronRight" size={18} className="shrink-0 text-faint" />
    </button>
  );
}

function MeTab({ db, w, goto, switchUser }: { db: Db; w: Worker; goto: (t: WTab) => void; switchUser: () => void }) {
  const refs = db.references.filter((r) => r.workerId === w.id);
  const got = refs.some((r) => r.status === "SUBMITTED");
  const unread = unreadCount(db, w.id);
  const cohort = db.cohorts.find((c) => c.id === w.cohortId);
  return (
    <>
      <section>
        <Title>Screening</Title>
        <Card className="divide-y divide-line p-0">
          <MeRow icon="message" label="AI screening interview" onClick={() => goto("interview")} status={<Pill tone={w.interviewDone ? "green" : "grey"}>{w.interviewDone ? "Done" : "To do"}</Pill>} />
          <MeRow icon="video" label="Video intro" onClick={() => goto("video")} status={<Pill tone={w.videoIntroDone ? "green" : "grey"}>{w.videoIntroDone ? "Recorded" : "To do"}</Pill>} />
          <MeRow icon="file" label="Placement reference" onClick={() => goto("reference")} status={<Pill tone={got ? "green" : refs.length ? "blue" : "grey"}>{got ? "Received" : refs.length ? "Requested" : "Ask your supervisor"}</Pill>} />
        </Card>
      </section>
      <section>
        <Title>Qualifications and training</Title>
        <Card className="divide-y divide-line p-0">
          <div className="px-4 py-3">
            <p className="text-[15px] font-medium">{cohort?.course ?? "Course not linked"}</p>
            <p className="mt-0.5 text-[13px] text-muted">{w.unitsCompleted.length} units completed · {w.placementHours} placement hours · from your student record</p>
          </div>
          <MeRow icon="book" label="Courses" detail="Free training for active workers" onClick={() => goto("courses")} />
        </Card>
      </section>
      <section>
        <Title>About you</Title>
        <Card className="divide-y divide-line p-0">
          <MeRow icon="globe" label="Languages and cultural knowledge" detail={`${w.languages.length ? w.languages.join(", ") : "Not added"}${w.culturalKnowledge.length ? ` · ${w.culturalKnowledge.map((k) => CULTURE_TAGS[k] ?? k).join(", ")}` : ""}`} onClick={() => goto("profile")} />
          <MeRow icon="bell" label="Alerts" detail={unread ? `${unread} unread` : "All read"} onClick={() => goto("alerts")} />
        </Card>
      </section>
      <Btn variant="secondary" className="h-12 w-full" onClick={switchUser}>Switch user</Btn>
    </>
  );
}

function Wallet({ db, w, now, goto, openRefresher, openCheck }: { db: Db; w: Worker; now: Date; goto: (t: WTab) => void; openRefresher: (t: CredentialType) => void; openCheck: (t: CredentialType) => void }) {
  const addable = addableFor(w);
  const refs = db.references.filter((r) => r.workerId === w.id);
  const gotRef = refs.some((r) => r.status === "SUBMITTED");
  const types = (Object.keys(CREDENTIAL_LABELS) as (keyof typeof CREDENTIAL_LABELS)[]).filter(
    (t) => w.credentials.some((c) => c.type === t) || ["NDIS_SCREENING", "POLICE_CHECK", "FIRST_AID", "CPR", "CODE_OF_CONDUCT"].includes(t) || (t === "VISA_WORK_RIGHTS" && addable.includes(t)),
  );
  return (
    <>
      <Title>Credential wallet</Title>
      <div className="space-y-2">
        {types.map((t) => {
          const c = w.credentials.filter((x) => x.type === t).sort((a, b) => +(b.expiresAt ?? 8.64e15) - +(a.expiresAt ?? 8.64e15))[0];
          const days = c?.expiresAt ? daysUntil(c.expiresAt, now) : null;
          const tone = !c ? "grey" : c.status === "PENDING" ? "blue" : c.status === "REJECTED" ? "red" : days !== null && days < 0 ? "red" : days !== null && days <= 60 ? "amber" : "green";
          const label = !c ? "Missing" : c.status === "PENDING" ? "Checking" : c.status === "REJECTED" ? "Rejected" : days !== null && days < 0 ? "Expired" : days !== null && days <= 60 ? `${days} days left` : "Verified";
          return (
            <Card key={t} className="flex items-center justify-between gap-3 p-3">
              <div>
                <p className="text-sm font-medium">{CREDENTIAL_LABELS[t]}</p>
                <p className="text-xs text-muted">{c?.number ? `${c.number} · ` : ""}{c?.expiresAt ? `Expires ${fmtDay(c.expiresAt)}` : !c ? "Not added yet" : c.status === "VERIFIED" ? "No expiry" : c.status === "PENDING" ? "Sent for checking" : "Not accepted"}{c?.verifiedBy ? ` · ${c.verifiedBy}` : ""}</p>
                {c?.status === "REJECTED" && c.reviewNote && <p className="text-xs text-bad">{c.reviewNote}</p>}
                {addable.includes(t) && (!c || c.status === "REJECTED" || tone === "red" || tone === "amber") && <button className="mr-3 text-xs font-semibold text-accent-ink" onClick={() => openCheck(t)}>{c ? "Add the new one →" : "Add it →"}</button>}
                {RENEWABLE[t] && (tone === "amber" || tone === "red" || !c) && <button className="text-xs font-semibold text-accent-ink" onClick={() => openRefresher(t)}>{bookedRefresher(db, w.id, t) ? `Refresher booked ${fmtDay(bookedRefresher(db, w.id, t)!.s.startsAt)}` : "Book a course with the RTO →"}</button>}
              </div>
              <Pill tone={tone}>{label}</Pill>
            </Card>
          );
        })}
      </div>
      <Title>Screening</Title>
      <Card className="space-y-2 text-sm">
        <button className="flex w-full justify-between" onClick={() => goto("interview")}><span>AI screening interview</span><Pill tone={w.interviewDone ? "green" : "grey"}>{w.interviewDone ? "Done" : "To do"}</Pill></button>
        <button className="flex w-full justify-between" onClick={() => goto("video")}><span>Video intro</span><Pill tone={w.videoIntroDone ? "green" : "grey"}>{w.videoIntroDone ? "Recorded" : "To do"}</Pill></button>
        <button className="flex w-full justify-between" onClick={() => goto("reference")}><span>Placement reference</span><Pill tone={gotRef ? "green" : refs.length ? "blue" : "grey"}>{gotRef ? "Received" : refs.length ? "Requested" : "Ask your supervisor"}</Pill></button>
      </Card>
      <Title>Trainer-verified skills</Title>
      <Card>
        {w.badges.length === 0 ? <p className="text-sm text-muted">Your trainers add badges as they sign off practical skills.</p> : (
          <ul className="space-y-2 text-sm">{w.badges.filter((b) => !b.revokedAt).map((b) => <li key={b.id}>🏅 <b>{b.label}</b> <span className="text-muted">· {b.trainerName}, {fmtDay(b.verifiedAt)}</span>{b.evidence && <span className="block text-xs text-muted">{b.evidence}</span>}</li>)}</ul>
        )}
      </Card>
      <button className="block w-full text-left" onClick={() => goto("profile")}>
        <Card className="text-sm">
          <p className="flex justify-between font-medium"><span>Languages and cultural knowledge</span><span className="text-accent-ink">Edit →</span></p>
          <p className="text-xs text-muted">{w.languages.join(", ") || "Not added"}{w.culturalKnowledge.length > 0 && ` · ${w.culturalKnowledge.map((k) => CULTURE_TAGS[k] ?? k).join(", ")}`}</p>
        </Card>
      </button>
    </>
  );
}

function roleFor(w: Worker, db: Db): InterviewRole {
  if (w.qualifiedRoles.includes("PERSONAL_CARE")) return "PERSONAL_CARE";
  if (w.qualifiedRoles.includes("DISABILITY_SUPPORT")) return "DISABILITY_SUPPORT";
  return db.cohorts.find((c) => c.id === w.cohortId)?.course.includes("Disability") ? "DISABILITY_SUPPORT" : "PERSONAL_CARE";
}

function InterviewFlow({ db, update, w }: { db: Db; update: Ctx["update"]; w: Worker }) {
  const it = [...db.interviews].reverse().find((i) => i.workerId === w.id);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [spoken, setSpoken] = useState<"no" | "recording" | "check">("no");
  if (!it) {
    return (
      <>
        <Card>
          <h1 className="text-lg font-semibold">Five real situations, in your own words</h1>
          <p className="mt-2 text-sm text-muted">Read five short scenarios and say what you would do: type it, or record yourself saying it. It takes 10 to 15 minutes. Spelling and grammar don&apos;t count, and for recordings only your words are read, never your face, accent or manner.</p>
        </Card>
        <Card className="text-sm"><Title>What we look at</Title><p>✓ Keeping people safe and staying within your role</p><p>✓ Dignity, choice and respectful care</p><p>✓ Following the plan, reporting and asking for help</p></Card>
        <Btn className="w-full py-3" onClick={() => update((d) => { d.interviews.push({ id: uid(), workerId: w.id, role: roleFor(w, d), status: "IN_PROGRESS", answers: [], result: null, band: null }); })}>Start interview</Btn>
      </>
    );
  }
  const qs = QUESTIONS[it.role as InterviewRole];
  if (it.status === "IN_PROGRESS") {
    const q = qs[it.answers.length];
    const submit = async () => {
      const answers = [...it.answers, { questionId: q.id, answer: text.trim(), ...(spoken === "check" ? { clipId: "demo" } : {}) }];
      setText("");
      setSpoken("no");
      if (answers.length < qs.length) {
        update((d) => { d.interviews.find((x) => x.id === it.id)!.answers = answers; });
        return;
      }
      setBusy(true);
      const result = await stubProvider.scoreInterview(it.role as InterviewRole, answers.map((a) => ({ question: qs.find((x) => x.id === a.questionId)!, answer: a.answer })));
      update((d) => {
        const x = d.interviews.find((y) => y.id === it.id)!;
        const why = reviewReason(result, it.id);
        Object.assign(x, { answers, result, status: "COMPLETED", band: interviewBand(result), reviewReason: why });
        if (why) openTask(d, "INTERVIEW", it.id, w.id, why);
        d.workers.find((y) => y.id === w.id)!.interviewDone = true;
      });
      setBusy(false);
    };
    return (
      <>
        <div><p className="mb-1 text-xs text-muted">Question {it.answers.length + 1} of {qs.length} · {ROLE_LABELS[it.role as Role]}</p><Progress value={it.answers.length} max={qs.length} /></div>
        <Card><p className="text-base font-medium leading-relaxed">{q.text}</p></Card>
        {spoken === "recording" ? (
          <>
            <Card className="text-sm">I agree to CareMatch storing this recording in Australia. Only the words I say are assessed. My RTO and CareMatch reviewers see it, never facilities, and I can delete it once my interview is scored.</Card>
            <div className="grid aspect-[4/3] place-items-center rounded-card bg-black px-6 text-center text-sm text-zinc-400">The real app records your answer here with your phone camera. This demo skips the camera and goes straight to the transcript.</div>
            <Btn className="w-full py-3" onClick={() => { setText(SAMPLE_ANSWERS[q.id] ?? ""); setSpoken("check"); }}>Record my answer (demo)</Btn>
            <button className="block w-full text-center text-sm font-medium text-accent-ink" onClick={() => setSpoken("no")}>Type my answer instead</button>
          </>
        ) : (
          <>
            {spoken === "check" && (
              <>
                <div className="grid aspect-[4/3] place-items-center rounded-card bg-zinc-800 text-sm text-zinc-300">Your recorded answer plays here</div>
                <Card className="text-sm"><p className="font-medium">Check the transcript of your answer</p><p className="mt-1 text-muted">This is what gets scored. Fix anything the captions got wrong so it matches what you said.</p></Card>
              </>
            )}
            <textarea id="answer" value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder="What would you do, step by step?" className="w-full rounded-card border border-line-strong bg-raised p-3 text-base" />
            <div className="flex gap-2">
              <Btn className="flex-1 py-3" disabled={text.trim().length < 30 || busy} onClick={submit}>{it.answers.length + 1 === qs.length ? "Finish and get my summary" : "Next question"}</Btn>
              {spoken === "no" && <Btn variant="secondary" onClick={() => setText(`I would ${q.lookFor.join(", then ")}. I'd stay calm, explain what is happening and report it to the RN or team leader.`)}>Fill example</Btn>}
            </div>
            <button className="block w-full text-center text-sm font-medium text-accent-ink" onClick={() => { setText(""); setSpoken(spoken === "check" ? "recording" : "recording"); }}>{spoken === "check" ? "Record it again" : "Prefer to say it? Record your answer"}</button>
          </>
        )}
        <p className="text-xs text-muted">Demo: answers are scored by the stand-in scorer. With an API key the real app uses Claude.</p>
      </>
    );
  }
  const r = it.result as InterviewResult;
  return (
    <>
      <Card>
        <div className="flex items-center justify-between"><h1 className="text-lg font-semibold">Interview complete</h1>{it.band && <Pill tone={it.band === "NEEDS_CONVERSATION" ? "amber" : "green"}>{BAND_LABELS[it.band as Band]}</Pill>}</div>
        <p className="mt-2 text-sm">{r.summary}</p>
      </Card>
      {r.strengths.length > 0 && <Card><Title>Strengths</Title><ul className="list-disc pl-5 text-sm">{r.strengths.map((x) => <li key={x}>{x}</li>)}</ul></Card>}
      {r.developmentAreas.length > 0 && <Card><Title>To strengthen</Title><ul className="list-disc pl-5 text-sm">{r.developmentAreas.map((x) => <li key={x}>{x}</li>)}</ul></Card>}
      {r.tags.length > 0 && <Card><Title>Shown on your profile</Title><div className="flex flex-wrap gap-1">{r.tags.map((t) => <Pill key={t} tone="blue">{TAG_LABELS[t] ?? t}</Pill>)}</div></Card>}
      <p className="px-1 text-xs text-muted">Score {interviewScore(r)} (only visible to you and the RTO). Facilities see your summary and tags.</p>
    </>
  );
}

function VideoFlow({ db, update, w }: { db: Db; update: Ctx["update"]; w: Worker }) {
  const v = [...db.videos].reverse().find((x) => x.workerId === w.id && x.status === "SCORED");
  const [step, setStep] = useState<"intro" | "transcript">(v ? "intro" : "intro");
  const [promptKey, setPromptKey] = useState<string>(VIDEO_PROMPTS[0].key);
  const [consent, setConsent] = useState(false);
  const [text, setText] = useState("");
  const [redo, setRedo] = useState(false);
  if (v && !redo) {
    const r = v.result as VideoResult;
    return (
      <>
        <div className="grid aspect-[4/3] place-items-center rounded-card bg-zinc-800 text-sm text-zinc-300">Video clip plays here</div>
        <Card><Title>What facilities see next to your clip</Title><p className="text-sm">{r.summary}</p><div className="mt-2 flex flex-wrap gap-1">{r.tags.map((t) => <Pill key={t} tone="blue">{VIDEO_TAG_LABELS[t] ?? t}</Pill>)}</div><p className="mt-3 text-xs text-muted">Question: {v.promptText}</p></Card>
        <div className="flex gap-2">
          <Btn variant="secondary" className="flex-1" onClick={() => setRedo(true)}>Record a new one</Btn>
          <Btn variant="secondary" className="flex-1 text-bad" onClick={() => update((d) => { d.videos = d.videos.filter((x) => x.id !== v.id); d.workers.find((y) => y.id === w.id)!.videoIntroDone = false; })}>Delete video</Btn>
        </div>
      </>
    );
  }
  if (step === "transcript") {
    const prompt = VIDEO_PROMPTS.find((p) => p.key === promptKey)!;
    return (
      <>
        <Card className="text-sm"><p className="font-medium">This is what the AI will read.</p><p className="mt-1 text-muted">Fix anything the captions got wrong. Nothing is assessed until you press Submit.</p></Card>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} className="w-full rounded-card border border-line-strong bg-raised p-3 text-base" />
        <Btn className="w-full py-3" onClick={async () => {
          const result = await stubProvider.scoreVideoTranscript(prompt.text, text);
          update((d) => {
            d.videos = d.videos.filter((x) => x.workerId !== w.id);
            d.videos.push({ id: uid(), workerId: w.id, promptKey, promptText: prompt.text, transcript: text, result, status: "SCORED" });
            d.workers.find((y) => y.id === w.id)!.videoIntroDone = true;
          });
          setRedo(false);
        }}>Submit</Btn>
      </>
    );
  }
  return (
    <>
      <Card>
        <h1 className="text-lg font-semibold">Show employers how you communicate</h1>
        <p className="mt-1 text-sm text-muted">Record 1 to 2 minutes. Practise first, re-record as often as you like.</p>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div><p className="font-semibold text-ok">Assessed</p><p>Answers the question</p><p>Experience and care values</p><p>Clarity</p><p>Being understood, not accent</p></div>
          <div className="text-muted"><p className="font-semibold text-muted">Never assessed</p><p>Face or expressions</p><p>Body language</p><p>Emotion or personality</p><p>Accent, looks, age</p></div>
        </div>
      </Card>
      {VIDEO_PROMPTS.map((p) => (
        <label key={p.key} className={`flex gap-3 rounded-card border bg-raised p-3 text-sm ${promptKey === p.key ? "border-accent" : "border-line"}`}>
          <input type="radio" checked={promptKey === p.key} onChange={() => setPromptKey(p.key)} />{p.text}
        </label>
      ))}
      <label className="flex items-start gap-3 rounded-card bg-raised p-3 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" /><span><b>I agree</b> to CareMatch storing my video in Australia and showing it to facilities considering me. Only my words are assessed. I can delete it any time.</span></label>
      <div className="grid aspect-[4/3] place-items-center rounded-card bg-black px-6 text-center text-sm text-zinc-400">The real app records here with your phone camera. This demo skips the camera and goes straight to the transcript.</div>
      <Btn className="w-full py-3" disabled={!consent} onClick={() => { setText(SAMPLE_TRANSCRIPTS[promptKey]); setStep("transcript"); }}>Record (demo)</Btn>
    </>
  );
}

// ---------- Facility ----------
function FacilityApp(ctx: Ctx & { facilityId: string }) {
  const { db, facilityId } = ctx;
  const f = db.facilities.find((x) => x.id === facilityId)!;
  const [view, setView] = useState<{ v: "list" } | { v: "new" } | { v: "residents" } | { v: "shift"; id: string }>({ v: "list" });
  return (
    <StaffFrame
      title={f.name}
      subtitle={`Facility portal · ${SETTING_LABELS[f.setting]}`}
      nav={[{ key: "list", label: "Shifts", icon: "calendar" }, { key: "new", label: "Post a shift", icon: "plus" }, { key: "residents", label: "Residents", icon: "users" }]}
      active={view.v === "shift" ? "list" : view.v}
      onSelect={(k) => setView({ v: k } as typeof view)}
      onSwitch={() => ctx.go({ kind: "home" })}
    >
        {view.v === "list" && <ShiftList {...ctx} open={(id) => setView({ v: "shift", id })} post={() => setView({ v: "new" })} />}
        {view.v === "new" && <PostShift {...ctx} done={(id) => setView({ v: "shift", id })} />}
        {view.v === "shift" && <ShiftDetail {...ctx} shiftId={view.id} />}
        {view.v === "residents" && <FacilityResidents db={ctx.db} update={ctx.update} facilityId={facilityId} />}
    </StaffFrame>
  );
}

const STATUS: Record<string, [string, keyof typeof tones]> = { OPEN: ["Open", "amber"], OFFERED: ["Offer sent", "blue"], BOOKED: ["Booked", "green"], CANCELLED: ["Cancelled", "grey"] };

function ShiftList({ db, facilityId, open, post }: Ctx & { facilityId: string; open: (id: string) => void; post: () => void }) {
  const now = new Date();
  const shifts = db.shifts.filter((s) => s.facilityId === facilityId && s.startsAt > now).sort((a, b) => +a.startsAt - +b.startsAt);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {[["Upcoming shifts", shifts.length], ["Still to fill", shifts.filter((s) => s.status === "OPEN").length], ["Booked", shifts.filter((s) => s.status === "BOOKED").length]].map(([l, v]) => (
          <Card key={l as string}><p className="text-sm text-muted">{l}</p><p className="text-2xl font-bold">{v}</p></Card>
        ))}
      </div>
      <Card className="p-0">
        <div className="flex items-center justify-between border-b border-line px-4 py-3"><h2 className="font-semibold">Upcoming shifts</h2><Btn onClick={post}>Post a shift</Btn></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">When</th><th className="px-4 py-2">Role</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Worker</th><th /></tr></thead>
            <tbody>
              {shifts.map((s) => {
                const b = db.bookings.find((x) => x.shiftId === s.id && (x.status === "OFFERED" || x.status === "ACCEPTED"));
                return (
                  <tr key={s.id} className="border-t border-line">
                    <td className="px-4 py-2 whitespace-nowrap">{fmtShift(s.startsAt, s.endsAt)}</td>
                    <td className="px-4 py-2">{ROLE_LABELS[s.role]}</td>
                    <td className="px-4 py-2"><Pill tone={STATUS[s.status][1]}>{STATUS[s.status][0]}</Pill></td>
                    <td className="px-4 py-2">{b ? db.workers.find((w) => w.id === b.workerId)!.name : "—"}</td>
                    <td className="px-4 py-2 text-right"><button className="font-semibold text-accent-ink" onClick={() => open(s.id)}>{s.status === "OPEN" ? "See matches" : "View"}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function PostShift({ db, update, facilityId, done }: Ctx & { facilityId: string; done: (id: string) => void }) {
  const f = db.facilities.find((x) => x.id === facilityId)!;
  const roles: Role[] = f.setting === "NDIS" ? ["DISABILITY_SUPPORT"] : ["PERSONAL_CARE", "DISABILITY_SUPPORT"];
  const [form, setForm] = useState({ role: roles[0], date: sydneyAt(new Date(), 1, 12).toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" }), start: "07:00", end: "15:00", skills: [] as string[], language: "", children: false, rate: f.setting === "NDIS" ? "41.20" : "38.50", notes: "" });
  const field = "mt-1 w-full rounded-control border border-line-strong px-3 py-2 text-sm";
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const start = parseSydneyLocal(`${form.date}T${form.start}`);
    let end = parseSydneyLocal(`${form.date}T${form.end}`);
    if (end <= start) end = new Date(end.getTime() + 86_400_000);
    const id = uid();
    update((d) => d.shifts.push({ id, facilityId, role: form.role, setting: f.setting, startsAt: start, endsAt: end, skills: form.skills, involvesChildren: form.children, language: form.language || null, hourlyRate: Number(form.rate), notes: form.notes || null, status: "OPEN" }));
    done(id);
  };
  return (
    <Card className="mx-auto max-w-2xl">
      <h1 className="mb-1 text-lg font-semibold">Post a shift</h1>
      <p className="mb-4 text-sm text-muted">Only workers whose checks are current for this shift will be shown to you.</p>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium sm:col-span-2">Role<select id="role" className={field} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></label>
        <label className="text-sm font-medium">Date<input id="date" type="date" className={field} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm font-medium">Start<input id="start" type="time" className={field} value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></label>
          <label className="text-sm font-medium">End<input id="end" type="time" className={field} value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></label>
        </div>
        <fieldset className="sm:col-span-2"><legend className="text-sm font-medium">Skills needed</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">{Object.entries(SKILL_LABELS).map(([k, v]) => (
            <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.skills.includes(k)} onChange={(e) => setForm({ ...form, skills: e.target.checked ? [...form.skills, k] : form.skills.filter((x) => x !== k) })} />{v}</label>
          ))}</div>
        </fieldset>
        <label className="text-sm font-medium">Preferred language (optional)<select id="language" className={field} value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}><option value="">No preference</option>{LANGUAGES.map((l) => <option key={l}>{l}</option>)}</select><span className="mt-1 block text-xs font-normal text-muted">Ranks speakers higher. Never filters anyone out.</span></label>
        <label className="text-sm font-medium">Base hourly rate ($)<input id="rate" type="number" step="0.01" className={field} value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} /></label>
        <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2"><input type="checkbox" checked={form.children} onChange={(e) => setForm({ ...form, children: e.target.checked })} />Involves working with children (requires a WWCC)</label>
        <div className="sm:col-span-2"><Btn type="submit">Post and see matches</Btn></div>
      </form>
    </Card>
  );
}

function ShiftDetail({ db, update, facilityId, shiftId }: Ctx & { facilityId: string; shiftId: string }) {
  const s = db.shifts.find((x) => x.id === shiftId)!;
  const now = new Date();
  const [msg, setMsg] = useState<string | null>(null);
  const ms = toMatchShift(db, s);
  const active = db.bookings.find((b) => b.shiftId === s.id && (b.status === "OFFERED" || b.status === "ACCEPTED"));
  const declined = new Set(db.bookings.filter((b) => b.shiftId === s.id && b.status === "DECLINED").map((b) => b.workerId));
  const { matches, excluded } = useMemo(
    () => shortlist(db.workers.filter((w) => !declined.has(w.id)).map((w) => toMatchWorker(db, w, facilityId, now)), ms, now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, shiftId],
  );
  const counts = new Map<string, number>();
  for (const e of excluded) {
    const c = e.blockers[0].code;
    const k = c === "VISA_HOURS_CAP" ? "Would go over the student visa hours cap" : c === "NOT_QUALIFIED" ? "Not yet qualified for this role" : c === "CLASH" ? "Already booked at that time" : "Missing or lapsed checks for this shift";
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const fav = (wid: string) => db.favourites.some((f) => f.facilityId === facilityId && f.workerId === wid);
  const offer = (wid: string) => {
    const w = db.workers.find((x) => x.id === wid)!;
    const blockers = checkEligibility(toMatchWorker(db, w, facilityId), ms);
    if (blockers.length) return setMsg("That worker's checks changed and they can no longer take this shift.");
    const m = scoreWorker(toMatchWorker(db, w, facilityId), ms, new Date());
    update((d) => { d.bookings.push({ id: uid(), shiftId, workerId: wid, status: "OFFERED", matchScore: m.score, reasons: m.reasons }); d.shifts.find((x) => x.id === shiftId)!.status = "OFFERED"; });
  };
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4">
        <Card>
          <p className="text-xs font-semibold uppercase text-muted">{SETTING_LABELS[s.setting]}</p>
          <h1 className="text-lg font-semibold">{ROLE_LABELS[s.role]}</h1>
          <p className="mt-1 text-sm">{fmtShift(s.startsAt, s.endsAt)}</p>
          <p className="text-sm text-muted">${s.hourlyRate.toFixed(2)}/h base</p>
          <div className="mt-3 flex flex-wrap gap-1">{s.skills.map((k) => <Pill key={k}>{SKILL_LABELS[k] ?? k}</Pill>)}{s.language && <Pill tone="blue">{s.language} preferred</Pill>}{s.involvesChildren && <Pill tone="amber">Involves children</Pill>}</div>
        </Card>
        <Card>
          <Title>Checks required</Title>
          <ul className="space-y-1 text-sm">{requiredCredentials(ms, "CITIZEN").map((g) => <li key={g.join()}>✓ {g.map((t) => CREDENTIAL_LABELS[t]).join(" or ")}</li>)}<li className="text-muted">+ visa work rights and the 48 hour fortnight cap for visa holders</li></ul>
        </Card>
      </div>
      <div className="space-y-4 lg:col-span-2">
        {msg && <Banner tone="red">{msg}</Banner>}
        {active ? (() => {
          const w = db.workers.find((x) => x.id === active.workerId)!;
          return (
            <Card className="ring-2 ring-accent">
              <div className="flex items-center justify-between"><Title>{active.status === "ACCEPTED" ? "Booked" : "Offer sent, waiting for the worker"}</Title><Pill tone={active.status === "ACCEPTED" ? "green" : "blue"}>{active.status === "ACCEPTED" ? "Confirmed" : "Pending"}</Pill></div>
              <p className="text-lg font-semibold">{w.name}</p>
              <p className="text-sm text-accent-ink">{active.reasons.join(" · ")}</p>
              {active.status === "OFFERED" && <p className="mt-2 text-xs text-muted">Switch user to {w.name.split(" ")[0]} to accept it on the worker app.</p>}
              <h3 className="mt-4 mb-1 text-sm font-semibold">Compliance at time of booking</h3>
              <table className="w-full text-sm"><tbody>{w.credentials.map((c) => (
                <tr key={c.id} className="border-t border-line"><td className="py-1.5">{CREDENTIAL_LABELS[c.type]}</td><td className="py-1.5 text-muted">{c.expiresAt ? `to ${fmtDay(c.expiresAt)}` : "no expiry"}</td><td className="py-1.5 text-right"><Pill tone={isValidFor(c, s.endsAt) ? "green" : "red"}>{isValidFor(c, s.endsAt) ? "Valid for shift" : c.status.toLowerCase()}</Pill></td></tr>
              ))}</tbody></table>
              {active.status === "OFFERED" && <Btn variant="secondary" className="mt-3" onClick={() => update((d) => { d.bookings.find((b) => b.id === active.id)!.status = "CANCELLED"; d.shifts.find((x) => x.id === shiftId)!.status = "OPEN"; })}>Withdraw offer</Btn>}
            </Card>
          );
        })() : (
          <Card>
            <Title>Top matches</Title>
            {matches.length === 0 && <p className="text-sm text-muted">No compliant workers available.</p>}
            <ol className="divide-y divide-line">
              {matches.map((m, i) => {
                const w = db.workers.find((x) => x.id === m.workerId)!;
                const it = [...db.interviews].reverse().find((x) => x.workerId === w.id && x.status === "COMPLETED");
                const v = [...db.videos].reverse().find((x) => x.workerId === w.id && x.status === "SCORED");
                const ir = it?.result as InterviewResult | undefined;
                const vr = v?.result as VideoResult | undefined;
                const ref = [...db.references].filter((r) => r.workerId === w.id && r.status === "SUBMITTED").sort((a, b) => +(b.submittedAt ?? 0) - +(a.submittedAt ?? 0))[0];
                const hasBadges = w.badges.some((b) => !b.revokedAt);
                const parts = [ir && "Interview summary", vr && "video intro", ref && "placement reference", hasBadges && "skill sign-offs"].filter(Boolean) as string[];
                return (
                  <li key={m.workerId} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{i + 1}. {m.name} {fav(w.id) && <Icon name="star" size={14} className="fill-current inline align-[-1px] text-warn" />}</p>
                      <p className="text-sm text-accent-ink">{m.reasons.join(" · ")}</p>
                      <p className="mt-1 text-xs text-muted">{w.suburb}{w.languages.length > 1 ? ` · Speaks ${w.languages.filter((l) => l !== "English").join(", ")}` : ""}</p>
                      {parts.length ? (
                        <details className="mt-2 rounded-control bg-surface p-2 text-sm">
                          <summary className="cursor-pointer text-xs font-semibold text-muted">{parts.map((p, i) => (i === 0 ? p : i === parts.length - 1 ? ` and ${p}` : `, ${p}`)).join("")}</summary>
                          {ref && <ReferenceBlock r={ref} />}
                          <BadgeBlock w={w} />
                          {ir && <div className="mt-2"><p>{ir.summary}</p><div className="mt-1 flex flex-wrap gap-1">{ir.tags.map((t) => <Pill key={t} tone="blue">{TAG_LABELS[t] ?? t}</Pill>)}</div></div>}
                          {vr && <div className="mt-3"><p className="text-xs text-muted">Video: &ldquo;{v!.promptText}&rdquo;</p><p className="mt-1">{vr.summary}</p><div className="mt-1 flex flex-wrap gap-1">{vr.tags.map((t) => <Pill key={t}>{VIDEO_TAG_LABELS[t] ?? t}</Pill>)}</div><p className="mt-1 text-xs text-faint">AI summarised the words only. Watch the clip to judge for yourself.</p></div>}
                        </details>
                      ) : <p className="mt-1 text-xs text-faint">Interview, video intro and reference not done yet</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Pill tone="green">{m.score}% fit</Pill>
                      <Btn variant="ghost" className="px-2" onClick={() => update((d) => { const i2 = d.favourites.findIndex((f) => f.facilityId === facilityId && f.workerId === w.id); if (i2 >= 0) d.favourites.splice(i2, 1); else d.favourites.push({ facilityId, workerId: w.id }); })}><Icon name="star" size={18} className={fav(w.id) ? "fill-current text-warn" : ""} /><span className="sr-only">{fav(w.id) ? "Remove favourite" : "Favourite"}</span></Btn>
                      <Btn onClick={() => offer(w.id)}>Offer shift</Btn>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        )}
        <Card>
          <Title>{excluded.length} workers not shown</Title>
          <p className="text-xs text-muted">Counts only. Facilities don&apos;t see who was filtered out or their personal check details.</p>
          <ul className="mt-2 space-y-1 text-sm">{[...counts.entries()].map(([k, n]) => <li key={k}><b>{n}</b> · {k}</li>)}</ul>
        </Card>
      </div>
    </div>
  );
}

// ---------- RTO ----------
type RtoTab = "pipeline" | "badges" | "references" | "refreshers" | "courses" | "import" | "outcomes";

function RtoConsole(ctx: Ctx) {
  const [tab, setTab] = useState<RtoTab>("pipeline");
  const nav: StaffNavItem<RtoTab>[] = [
    { key: "pipeline", label: "Overview", icon: "home", section: "Students" },
    { key: "import", label: "Import records", icon: "upload", section: "Students" },
    { key: "badges", label: "Skill sign-offs", icon: "award", section: "Quality" },
    { key: "references", label: "References", icon: "message", section: "Quality" },
    { key: "refreshers", label: "Renewals and alerts", icon: "refresh", section: "Quality" },
    { key: "courses", label: "Courses", icon: "book", section: "Quality" },
    { key: "outcomes", label: "Outcomes", icon: "chart", section: "Reports" },
  ];
  return (
    <StaffFrame title="Western Sydney campus" subtitle="RTO console" nav={nav} active={tab} onSelect={(k) => { setTab(k); window.scrollTo(0, 0); }} onSwitch={() => ctx.go({ kind: "home" })}>
        {tab === "pipeline" && <RtoPipeline {...ctx} />}
        {tab === "badges" && <RtoBadges db={ctx.db} update={ctx.update} />}
        {tab === "references" && <RtoReferences db={ctx.db} update={ctx.update} openSupervisor={(refId) => ctx.go({ kind: "supervisor", refId })} />}
        {tab === "refreshers" && <RtoRefreshers db={ctx.db} update={ctx.update} />}
        {tab === "courses" && <RtoCourses db={ctx.db} update={ctx.update} />}
        {tab === "import" && <RtoImportTabs db={ctx.db} update={ctx.update} />}
        {tab === "outcomes" && <RtoOutcomes db={ctx.db} />}
    </StaffFrame>
  );
}

function RtoPipeline({ db }: Ctx) {
  const now = new Date();
  const rows = db.workers.map((w) => {
    const mw = toMatchWorker(db, w, null, now);
    const items = readiness({ ...mw, interviewDone: w.interviewDone, videoIntroDone: w.videoIntroDone, placementHours: w.placementHours }, now);
    return { w, items, done: items.filter((i) => i.done).length, worked: mw.totalShifts, expiring: expiringSoon(w.credentials, now) };
  }).sort((a, b) => a.w.name.localeCompare(b.w.name));
  const posted = db.shifts.filter((s) => s.status !== "CANCELLED").length;
  const filled = db.shifts.filter((s) => s.status === "BOOKED").length;
  const grads = rows.filter((r) => r.w.graduatedAt);
  const needsReview = db.interviews.filter((i) => i.band === "NEEDS_CONVERSATION").length;
  return (
    <>
        <div className="grid gap-4 sm:grid-cols-4">
          <Card><p className="text-sm text-muted">Students and graduates</p><p className="text-2xl font-bold">{rows.length}</p></Card>
          <Card><p className="text-sm text-muted">Shift fill rate</p><p className="text-2xl font-bold">{posted ? Math.round((filled / posted) * 100) : 0}%</p><p className="text-xs text-faint">Pilot target 70%</p></Card>
          <Card><p className="text-sm text-muted">Graduates with a first shift</p><p className="text-2xl font-bold">{grads.length ? Math.round((grads.filter((r) => r.worked > 0).length / grads.length) * 100) : 0}%</p><p className="text-xs text-faint">Target 50% within 30 days</p></Card>
          <Card><p className="text-sm text-muted">Interviews needing a conversation</p><p className="text-2xl font-bold">{needsReview}</p></Card>
        </div>
        <Card>
          <Title>Cohort pipeline</Title>
          <div className="grid gap-3 sm:grid-cols-5">{STAGES.map(([k, l]) => { const n = rows.filter((r) => r.w.stage === k).length; return <div key={k}><p className="text-sm text-muted">{l}</p><p className="text-2xl font-bold">{n}</p><Progress value={n} max={Math.max(1, ...STAGES.map(([kk]) => rows.filter((r) => r.w.stage === kk).length))} /></div>; })}</div>
        </Card>
        <Card className="p-0">
          <div className="border-b border-line px-4 py-3"><h2 className="font-semibold">Readiness by student</h2></div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted"><tr><th className="px-4 py-2">Student</th><th className="px-4 py-2">Stage</th><th className="w-36 px-4 py-2">Ready to work</th><th className="px-4 py-2">Still needed</th><th className="px-4 py-2">Shifts</th></tr></thead>
              <tbody>{rows.map(({ w, items, done, worked, expiring }) => (
                <tr key={w.id} className="border-t border-line align-top">
                  <td className="px-4 py-2"><p className="font-medium">{w.name}</p><p className="text-xs text-muted">{w.studentId}{w.visaType === "STUDENT" ? " · student visa" : ""}</p></td>
                  <td className="px-4 py-2 whitespace-nowrap">{stageLabel(w.stage)}</td>
                  <td className="px-4 py-2"><p className="mb-1 text-xs">{done} of {items.length}</p><Progress value={done} max={items.length} tone={done === items.length ? "brand" : "amber"} /></td>
                  <td className="px-4 py-2"><div className="flex flex-wrap gap-1">{items.filter((i) => !i.done).map((i) => <Pill key={i.key} tone="amber">{i.label}</Pill>)}{expiring.map((c) => <Pill key={c.type} tone="red">{CREDENTIAL_LABELS[c.type]} expires in {daysUntil(c.expiresAt!, now)}d</Pill>)}{done === items.length && expiring.length === 0 && <Pill tone="green">Ready</Pill>}</div></td>
                  <td className="px-4 py-2">{worked}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
    </>
  );
}

function Boot() {
  useEffect(() => { document.title = "CareMatch demo"; }, []);
  return <App />;
}

createRoot(document.getElementById("root")!).render(<Boot />);
