/**
 * Upskill nudges for the clickable demo: the worker's courses page and home card, and the RTO's
 * tier settings, catalogue and paid place requests. Same rules as the app (src/lib/upskill).
 */
import React, { useState } from "react";
import { CREDENTIAL_LABELS, expiringSoon, type CredentialType } from "../src/lib/compliance";
import { SKILL_LABELS, UNIT_SKILLS } from "../src/lib/matching";
import { RENEWABLE } from "../src/lib/alerts";
import {
  DEFAULT_SETTINGS, TIER_NAMES, dollars, lcFirst, nextTier, priceFor, recommend, settingsErrors, shiftsInWindow, tierFor, tierPerks,
  type CourseKind, type CourseLike, type Settings,
} from "../src/lib/upskill";
import { fmtDay } from "../src/lib/time";
import { uid, type Db, type Worker } from "./store";
import { Banner, Btn, Card, Pill, Progress, Title } from "./ui";

type Update = (fn: (d: Db) => void) => void;
const field = "mt-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";

export const settingsOf = (db: Db): Settings => db.upskillSettings?.[0] ?? DEFAULT_SETTINGS;

function completedShiftEnds(db: Db, workerId: string, now: Date): Date[] {
  return db.bookings
    .filter((b) => b.workerId === workerId && b.status === "ACCEPTED")
    .map((b) => db.shifts.find((s) => s.id === b.shiftId)!)
    .filter((s) => s && s.status !== "CANCELLED" && s.endsAt <= now)
    .map((s) => s.endsAt);
}

export function upskillFor(db: Db, w: Worker, now: Date) {
  const s = settingsOf(db);
  const shifts = shiftsInWindow(completedShiftEnds(db, w.id, now), now, s.windowDays);
  const tier = tierFor(shifts, s);
  const courses = (db.courses ?? []).filter((c) => c.active);
  const enrolments = (db.courseEnrolments ?? []).filter((e) => e.workerId === w.id && e.status !== "CANCELLED");
  const demandedSkills: Record<string, number> = {};
  for (const sh of db.shifts) if (sh.status === "OPEN" && sh.startsAt > now) for (const k of sh.skills) demandedSkills[k] = (demandedSkills[k] ?? 0) + 1;
  const latest = new Map<string, Worker["credentials"][number]>();
  for (const c of w.credentials.filter((x) => x.status === "VERIFIED")) {
    const cur = latest.get(c.type);
    if (!cur || (c.expiresAt ?? new Date(8.64e15)) > (cur.expiresAt ?? new Date(8.64e15))) latest.set(c.type, c);
  }
  const renewals = [
    ...[...latest.values()].filter((c) => c.expiresAt && c.expiresAt < now).map((c) => ({ type: c.type, daysLeft: 0 })),
    ...expiringSoon([...latest.values()], now).map((c) => ({ type: c.type, daysLeft: Math.ceil((c.expiresAt!.getTime() - now.getTime()) / 86_400_000) })),
  ];
  const skills = [...new Set([...w.badges.filter((b) => !b.revokedAt).map((b) => b.skill), ...w.unitsCompleted.flatMap((u) => UNIT_SKILLS[u] ?? [])])];
  const recs = recommend(courses, { renewals, skills, unitsCompleted: w.unitsCompleted, demandedSkills, enrolledCourseIds: enrolments.map((e) => e.courseId) }, SKILL_LABELS);
  return { settings: s, shifts, tier, next: nextTier(shifts, s), courses, enrolments, recs, price: (c: CourseLike) => priceFor(c, tier, shifts, s) };
}

export function TrainingNudge({ db, w, open }: { db: Db; w: Worker; open: () => void }) {
  const up = upskillFor(db, w, new Date());
  const top = up.recs[0];
  return (
    <Card>
      <div className="flex items-center justify-between"><Title>Training</Title><button className="mb-2 text-xs font-semibold text-brand-700" onClick={open}>All courses →</button></div>
      <p className="text-sm">
        <b>{TIER_NAMES[up.tier]}</b> · {up.shifts} shift{up.shifts === 1 ? "" : "s"} in {up.settings.windowDays} days
        {up.next && <span className="text-zinc-500"> · {up.next.needed} more for {TIER_NAMES[up.next.tier]}</span>}
      </p>
      {top && (
        <button onClick={open} className="mt-2 flex w-full items-center justify-between gap-2 rounded-lg bg-brand-50 px-3 py-2 text-left text-sm">
          <span><span className="block text-xs text-brand-700">{top.reason}</span><b>{top.course.title}</b></span>
          <Pill tone={up.price(top.course).cents === 0 ? "green" : "grey"}>{up.price(top.course).label}</Pill>
        </button>
      )}
    </Card>
  );
}

const KIND_LABEL: Record<CourseKind, string> = { REFRESHER: "Refreshers", CPD: "Short CPD modules", ACCREDITED: "Accredited units" };
const STATUS: Record<string, { label: string; tone: "green" | "amber" | "grey" }> = {
  ENROLLED: { label: "Enrolled", tone: "green" }, REQUESTED: { label: "Requested, campus will call", tone: "amber" }, COMPLETED: { label: "Completed", tone: "grey" },
};

export function WorkerCourses({ db, update, w, openRefresher }: { db: Db; update: Update; w: Worker; openRefresher: (t: CredentialType) => void }) {
  const [flash, setFlash] = useState<string | null>(null);
  const now = new Date();
  const up = upskillFor(db, w, now);
  const s = up.settings;
  const perks = tierPerks(s);
  const thresholds = [0, s.tier1Shifts, s.tier2Shifts, s.tier3Shifts];
  const enrolledIds = new Set(up.enrolments.map((e) => e.courseId));
  const title = (id: string) => db.courses.find((c) => c.id === id)?.title ?? "Course";

  function enrol(c: CourseLike) {
    const p = up.price(c);
    const status = p.cents === 0 ? "ENROLLED" : "REQUESTED";
    update((d) => {
      d.courseEnrolments.push({ id: uid(), courseId: c.id, workerId: w.id, status, priceCents: p.cents, tier: up.tier, createdAt: new Date() });
      d.notifications.push({
        id: uid(), workerId: w.id, kind: "course", dedupeKey: null, createdAt: new Date(), readAt: null,
        title: status === "ENROLLED" ? `You're enrolled: ${c.title}` : `Place requested: ${c.title}`,
        body: status === "ENROLLED" ? "It's free for you because you're working with us." : `The campus will contact you about payment (${dollars(p.cents)}) and start dates.`,
      });
    });
    setFlash(status === "ENROLLED" ? "You're enrolled. It's free because you're working with us." : "Place requested. The campus will contact you about payment and start dates.");
    window.scrollTo(0, 0);
  }
  const cancel = (id: string) => update((d) => { d.courseEnrolments.find((e) => e.id === id)!.status = "CANCELLED"; });

  const card = (c: CourseLike, reason?: string) => {
    const p = up.price(c);
    const free = p.cents === 0;
    const sessionType = c.credentialType && RENEWABLE[c.credentialType as CredentialType] ? (c.credentialType as CredentialType) : null;
    return (
      <Card key={(reason ? "r-" : "") + c.id} className={reason ? "border-brand-100" : ""}>
        {reason && <p className="mb-1 text-xs font-semibold text-brand-700">{reason}</p>}
        <div className="flex items-start justify-between gap-2">
          <div><p className="font-medium">{c.title}</p><p className="text-xs text-zinc-500">{[c.unitCode, c.durationLabel].filter(Boolean).join(" · ")}</p></div>
          <div className="text-right"><Pill tone={free ? "green" : "grey"}>{p.label}</Pill>{free && p.full > 0 && <p className="mt-0.5 text-[11px] text-zinc-400 line-through">{dollars(p.full)}</p>}</div>
        </div>
        <p className="mt-1 text-sm text-zinc-600">{c.description}</p>
        {p.unlock && <p className="mt-1 text-xs text-amber-800">{p.unlock}</p>}
        <div className="mt-2">
          {enrolledIds.has(c.id) ? <span className="text-xs font-semibold text-emerald-700">In my courses ✓</span>
            : sessionType ? <Btn className="px-3 py-1.5 text-xs" onClick={() => openRefresher(sessionType)}>Pick a session</Btn>
            : <Btn className="px-3 py-1.5 text-xs" variant={free ? "primary" : "secondary"} onClick={() => enrol(c)}>{free ? "Enrol free" : "Request a place"}</Btn>}
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      {flash && <Banner tone="green">{flash}</Banner>}
      <Card>
        <div className="flex items-start justify-between gap-2">
          <div><p className="text-xs uppercase tracking-wide text-zinc-500">Your training perks</p><p className="text-lg font-semibold">{TIER_NAMES[up.tier]}</p></div>
          <Pill tone={up.tier ? "green" : "grey"}>{up.shifts} shift{up.shifts === 1 ? "" : "s"} in {s.windowDays} days</Pill>
        </div>
        <p className="mt-1 text-sm text-zinc-600">{perks[up.tier]}</p>
        {up.next && (
          <>
            <div className="mt-3"><Progress value={up.shifts - thresholds[up.tier]} max={thresholds[up.next.tier] - thresholds[up.tier]} /></div>
            <p className="mt-2 text-xs text-zinc-500">{up.next.needed} more shift{up.next.needed === 1 ? "" : "s"} to reach <b>{TIER_NAMES[up.next.tier]}</b>: {lcFirst(perks[up.next.tier])}.</p>
          </>
        )}
        <details className="mt-3 text-xs text-zinc-500">
          <summary className="cursor-pointer font-medium text-brand-700">How it works</summary>
          <ul className="mt-2 space-y-1">
            <li>We count shifts you&apos;ve finished in the last {s.windowDays} days, so it goes up and down as you work.</li>
            <li>{s.tier1Shifts}+ shifts: {lcFirst(perks[1])}.</li>
            <li>{s.tier2Shifts}+ shifts: {lcFirst(perks[2])}.</li>
            <li>{s.tier3Shifts}+ shifts: {lcFirst(perks[3])}.</li>
            <li>Paid places are never charged in the app. The campus contacts you first.</li>
          </ul>
        </details>
      </Card>
      {up.recs.length > 0 && <section className="space-y-3"><Title>Suggested for you</Title>{up.recs.map((r) => card(r.course, r.reason))}</section>}
      {up.enrolments.length > 0 && (
        <Card>
          <Title>My courses</Title>
          <ul className="divide-y divide-black/5">
            {up.enrolments.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <div><p className="font-medium">{title(e.courseId)}</p><Pill tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Pill></div>
                {e.status !== "COMPLETED" && <button className="text-xs text-zinc-500 underline" onClick={() => cancel(e.id)}>Cancel</button>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {(["REFRESHER", "CPD", "ACCREDITED"] as const).map((k) => {
        const list = up.courses.filter((c) => c.kind === k);
        return list.length ? <section key={k} className="space-y-3"><Title>{KIND_LABEL[k]}</Title>{list.map((c) => card(c))}</section> : null;
      })}
    </div>
  );
}

const KIND: Record<string, string> = { REFRESHER: "Refresher", CPD: "CPD", ACCREDITED: "Accredited" };

export function RtoCourses({ db, update }: { db: Db; update: Update }) {
  const s = settingsOf(db);
  const [form, setForm] = useState<Settings>(s);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const now = new Date();
  const perks = tierPerks(s);
  const workers = db.workers.filter((w) => ["JOB_READY", "ACTIVE", "EMPLOYED"].includes(w.stage)).sort((a, b) => a.name.localeCompare(b.name));
  const count = (id: string) => shiftsInWindow(completedShiftEnds(db, id, now), now, s.windowDays);
  const byTier = [0, 1, 2, 3].map((t) => workers.filter((w) => tierFor(count(w.id), s) === t));
  const requests = db.courseEnrolments.filter((e) => e.status === "REQUESTED").sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const course = (id: string) => db.courses.find((c) => c.id === id)!;
  const worker = (id: string) => db.workers.find((w) => w.id === id)!;

  function save() {
    const errors = settingsErrors(form);
    if (errors.length) return setMsg({ tone: "red", text: errors.join(" ") });
    update((d) => { d.upskillSettings = [{ id: "default", ...form }]; });
    setMsg({ tone: "green", text: "Saved. Workers see the new thresholds straight away." });
  }
  function decide(id: string, ok: boolean) {
    update((d) => {
      const e = d.courseEnrolments.find((x) => x.id === id)!;
      e.status = ok ? "ENROLLED" : "CANCELLED";
      const c = d.courses.find((x) => x.id === e.courseId)!;
      d.notifications.push({ id: uid(), workerId: e.workerId, kind: "course", dedupeKey: null, createdAt: new Date(), readAt: null,
        title: ok ? `You're enrolled: ${c.title}` : `Place not confirmed: ${c.title}`,
        body: ok ? "Your place is confirmed. The campus will send your start details." : "The campus couldn't confirm this place. Call the campus if you'd like to talk about it." });
    });
    setMsg({ tone: "green", text: "Done. The student has been told." });
  }
  const num = (k: keyof Settings) => (
    <input type="number" value={form[k]} onChange={(e) => setForm({ ...form, [k]: Number(e.target.value) })} className={`${field} mt-0 w-20 shrink-0`} aria-label={k} />
  );

  return (
    <div className="space-y-6">
      {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <Title>Free training for active workers</Title>
          <p className="mb-3 text-sm text-zinc-600">A worker is active when they finish shifts through CareMatch. The more shifts in the window, the more training is free.</p>
          <div className="space-y-3 text-sm">
            <label className="flex items-center gap-2">Count completed shifts in the last {num("windowDays")} days</label>
            <label className="flex items-center gap-2">{num("tier1Shifts")}<span>+ shifts · {TIER_NAMES[1]}: {lcFirst(perks[1])}</span></label>
            <label className="flex items-center gap-2">{num("tier2Shifts")}<span>+ shifts · {TIER_NAMES[2]}: {lcFirst(perks[2])}</span></label>
            <label className="flex items-center gap-2">{num("tier3Shifts")}<span>+ shifts · {TIER_NAMES[3]}: free refreshers and CPD, plus a discount on accredited units</span></label>
            <label className="flex items-center gap-2">Accredited discount for {TIER_NAMES[3]} {num("tier3DiscountPct")} %</label>
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Check the accredited discount against your fee and marketing policies before using it. The Standards for RTOs limit inducements to enrol in accredited training. Set it to 0% to turn it off.</p>
            <Btn onClick={save}>Save thresholds</Btn>
          </div>
        </Card>
        <Card>
          <Title>Workers by tier, right now</Title>
          <ul className="space-y-3 text-sm">
            {[3, 2, 1, 0].map((t) => (
              <li key={t}>
                <div className="flex items-center justify-between"><b>{TIER_NAMES[t]}</b><Pill tone={t ? "green" : "grey"}>{byTier[t].length}</Pill></div>
                <p className="text-xs text-zinc-500">{byTier[t].map((w) => `${w.name} (${count(w.id)})`).join(", ") || "Nobody"}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-zinc-400">Job-ready, active and employed students. Numbers in brackets are completed shifts in the last {s.windowDays} days.</p>
        </Card>
      </div>

      <Card className="p-0">
        <div className="border-b border-black/5 px-4 py-3"><h2 className="font-semibold">Paid place requests</h2><p className="text-xs text-zinc-500">Nothing is charged in the app. Call the student, take payment your usual way, then confirm the place.</p></div>
        <table className="w-full text-sm"><tbody>
          {requests.length === 0 && <tr><td className="px-4 py-3 text-zinc-500">No requests waiting.</td></tr>}
          {requests.map((r) => {
            const c = course(r.courseId);
            return (
              <tr key={r.id} className="border-t border-black/5">
                <td className="px-4 py-2 font-medium">{worker(r.workerId).name}</td>
                <td className="px-4 py-2">{c.title}<span className="block text-xs text-zinc-500">{[c.unitCode, `requested ${fmtDay(r.createdAt)}`].filter(Boolean).join(" · ")}</span></td>
                <td className="px-4 py-2">{dollars(r.priceCents)}{r.priceCents < c.priceCents && <span className="block text-xs text-zinc-500">{TIER_NAMES[r.tier]} price</span>}</td>
                <td className="px-4 py-2"><div className="flex gap-2"><Btn className="px-2 py-1 text-xs" onClick={() => decide(r.id, true)}>Paid, enrol</Btn><Btn variant="secondary" className="px-2 py-1 text-xs" onClick={() => decide(r.id, false)}>Decline</Btn></div></td>
              </tr>
            );
          })}
        </tbody></table>
      </Card>

      <Card className="p-0">
        <div className="border-b border-black/5 px-4 py-3"><h2 className="font-semibold">Course catalogue</h2><p className="text-xs text-zinc-500">Prices are full prices. Workers see what they&apos;d pay at their tier. Hidden courses aren&apos;t shown to workers.</p></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-zinc-500"><tr><th className="px-4 py-2">Course</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Full price</th><th className="px-4 py-2">Free from</th><th className="px-4 py-2">Builds</th><th className="px-4 py-2">Places</th><th className="px-4 py-2"></th></tr></thead>
            <tbody>
              {db.courses.map((c) => (
                <tr key={c.id} className={`border-t border-black/5 ${c.active ? "" : "text-zinc-400"}`}>
                  <td className="px-4 py-2 font-medium">{c.title}<span className="block text-xs font-normal text-zinc-500">{[c.unitCode, c.durationLabel].filter(Boolean).join(" · ")}</span></td>
                  <td className="px-4 py-2">{KIND[c.kind]}</td>
                  <td className="px-4 py-2">{dollars(c.priceCents)}</td>
                  <td className="px-4 py-2 text-xs">{c.kind === "REFRESHER" ? `${TIER_NAMES[1]} (${s.tier1Shifts}+ shifts)` : c.kind === "CPD" ? `${TIER_NAMES[2]} (${s.tier2Shifts}+ shifts)` : s.tier3DiscountPct ? `${s.tier3DiscountPct}% off at ${s.tier3Shifts}+` : "Never"}</td>
                  <td className="px-4 py-2 text-xs">{c.credentialType ? `Renews ${CREDENTIAL_LABELS[c.credentialType as CredentialType]}` : c.skill ? SKILL_LABELS[c.skill] : "—"}</td>
                  <td className="px-4 py-2">{db.courseEnrolments.filter((e) => e.courseId === c.id && e.status !== "CANCELLED").length}</td>
                  <td className="px-4 py-2"><button className="text-xs text-brand-700 underline" onClick={() => update((d) => { const x = d.courses.find((y) => y.id === c.id)!; x.active = !x.active; })}>{c.active ? "Hide" : "Show"}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
