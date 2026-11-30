/**
 * Milestone 3 screens for the clickable demo: alerts, refresher booking, placement references,
 * trainer badges, and language and culture. Same rules as the real app, from src/lib.
 */
import React, { useState } from "react";
import { CREDENTIAL_LABELS, expiringSoon, type CredentialType } from "../src/lib/compliance";
import { CULTURE_TAGS, LANGUAGES, SKILL_LABELS, UNIT_CULTURE } from "../src/lib/matching";
import { RENEWABLE, alertStage, dueAlerts, refresherBlocker, renewedExpiry } from "../src/lib/alerts";
import { MIN_EVIDENCE_CHARS, checkBadge, unitForSkill } from "../src/lib/badges";
import { RATING_LABELS, REFERENCE_LINK_DAYS, REHIRE_LABELS, SCALE, linkState, type RatingKey } from "../src/lib/references";
import { daysUntil, fmtDay, fmtShift } from "../src/lib/time";
import { uid, type Db, type Reference, type Worker } from "./store";
import { Banner, Btn, Card, Pill, Title } from "./ui";

type Update = (fn: (d: Db) => void) => void;
const field = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";
const notify = (d: Db, workerId: string, kind: string, title: string, body: string) =>
  d.notifications.push({ id: uid(), workerId, kind, title, body, dedupeKey: null, createdAt: new Date(), readAt: null });

/** Runs the same reminder sweep as the real daily job. Returns how many were sent. */
export function runSweep(d: Db, now = new Date()): number {
  const creds = d.workers.flatMap((w) => w.credentials.map((c) => ({ ...c, workerId: w.id })));
  const sent = new Set(d.notifications.map((n) => n.dedupeKey).filter((k): k is string => !!k));
  const alerts = dueAlerts(creds, now, sent, (workerId, type, before) =>
    d.refresherBookings.some((b) => {
      const s = d.refresherSessions.find((x) => x.id === b.sessionId)!;
      return b.workerId === workerId && b.status === "BOOKED" && s.credentialType === type && s.startsAt > now && s.startsAt < before;
    }),
  );
  for (const a of alerts) d.notifications.push({ id: uid(), workerId: a.workerId, kind: "expiry", title: a.title, body: a.body, dedupeKey: a.dedupeKey, createdAt: now, readAt: null });
  return alerts.length;
}

export const unreadCount = (db: Db, workerId: string) => db.notifications.filter((n) => n.workerId === workerId && !n.readAt).length;
export const bookedRefresher = (db: Db, workerId: string, type: string, now = new Date()) =>
  db.refresherBookings
    .filter((b) => b.workerId === workerId && b.status === "BOOKED")
    .map((b) => ({ b, s: db.refresherSessions.find((x) => x.id === b.sessionId)! }))
    .find(({ s }) => s.credentialType === type && s.startsAt > now);

// ---------- Worker ----------
export function WorkerAlerts({ db, update, w }: { db: Db; update: Update; w: Worker }) {
  const items = db.notifications.filter((n) => n.workerId === w.id).sort((a, b) => +b.createdAt - +a.createdAt);
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <>
      {items.length === 0 && <Card><p className="text-sm text-zinc-600">Nothing yet. We&apos;ll tell you here before anything in your wallet expires.</p></Card>}
      {items.map((n) => (
        <Card key={n.id} className={`p-3 text-sm ${n.readAt ? "" : "border-l-4 border-l-brand-500"}`}>
          <p className="font-semibold">{n.title}</p>
          <p className="text-zinc-600">{n.body}</p>
          <p className="mt-1 text-xs text-zinc-400">{fmtDay(n.createdAt)}</p>
        </Card>
      ))}
      {unread > 0 && <Btn variant="secondary" className="w-full" onClick={() => update((d) => d.notifications.forEach((n) => { if (n.workerId === w.id && !n.readAt) n.readAt = new Date(); }))}>Mark all as read</Btn>}
      <p className="text-xs text-zinc-500">Text message alerts come with the SMS provider. For now alerts show here and on the home screen.</p>
    </>
  );
}

export function RefresherFlow({ db, update, w, type }: { db: Db; update: Update; w: Worker; type: CredentialType }) {
  const now = new Date();
  const course = RENEWABLE[type]!;
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const sessions = db.refresherSessions.filter((s) => s.credentialType === type && s.startsAt > now).sort((a, b) => +a.startsAt - +b.startsAt);
  const cred = w.credentials.filter((c) => c.type === type && c.status === "VERIFIED").sort((a, b) => +(b.expiresAt ?? 0) - +(a.expiresAt ?? 0))[0];
  const current = bookedRefresher(db, w.id, type, now);
  const book = (sid: string) => {
    const s = db.refresherSessions.find((x) => x.id === sid)!;
    const blocker = refresherBlocker(s, w.id, db.refresherBookings, db.refresherSessions, now);
    if (blocker) return setMsg({ tone: "red", text: blocker });
    update((d) => {
      const ex = d.refresherBookings.find((b) => b.sessionId === sid && b.workerId === w.id);
      if (ex) ex.status = "BOOKED";
      else d.refresherBookings.push({ id: uid(), sessionId: sid, workerId: w.id, status: "BOOKED", createdAt: now });
      notify(d, w.id, "refresher", "Refresher booked", `You're booked in at ${s.location}. Bring photo ID. We'll update your wallet when you finish.`);
    });
    setMsg({ tone: "green", text: "You're booked in. Reminders for this credential are paused while you're booked." });
  };
  return (
    <>
      {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
      <Card className="text-sm">
        <p className="font-semibold">{course.course}</p>
        <p className="text-zinc-600">Run by your RTO at the campus. Renews your {CREDENTIAL_LABELS[type]} for {course.months / 12} year{course.months > 12 ? "s" : ""}.</p>
        {cred?.expiresAt && <p className="mt-1 text-zinc-600">Your current one expires {fmtDay(cred.expiresAt)}.</p>}
      </Card>
      {current && (
        <Card className="ring-2 ring-brand-500">
          <Title>Your booking</Title>
          <p className="text-sm font-semibold">{fmtShift(current.s.startsAt, current.s.endsAt)}</p>
          <p className="text-sm text-zinc-600">{current.s.location}</p>
          <Btn variant="secondary" className="mt-3" onClick={() => { update((d) => { d.refresherBookings.find((b) => b.id === current.b.id)!.status = "CANCELLED"; }); setMsg(null); }}>Cancel booking</Btn>
        </Card>
      )}
      <Title>Upcoming sessions</Title>
      {sessions.map((s) => {
        const left = s.capacity - db.refresherBookings.filter((b) => b.sessionId === s.id && b.status === "BOOKED").length;
        const mine = current?.s.id === s.id;
        const late = cred?.expiresAt && s.startsAt > cred.expiresAt;
        return (
          <Card key={s.id} className="flex items-center justify-between gap-3 p-3">
            <div className="text-sm">
              <p className="font-medium">{fmtShift(s.startsAt, s.endsAt)}</p>
              <p className="text-xs text-zinc-500">{left > 0 ? `${left} of ${s.capacity} places left` : "Full"}{late ? " · after your expiry date" : ""}</p>
            </div>
            {mine ? <Pill tone="green">Booked</Pill> : <Btn className="px-3 py-1.5" disabled={!!current} onClick={() => book(s.id)}>Book</Btn>}
          </Card>
        );
      })}
    </>
  );
}

export function ProfileEdit({ update, w }: { update: Update; w: Worker }) {
  const [langs, setLangs] = useState(w.languages.filter((l) => l !== "English"));
  const [culture, setCulture] = useState(w.culturalKnowledge);
  const [saved, setSaved] = useState(false);
  const fromUnits = new Set(w.unitsCompleted.flatMap((u) => UNIT_CULTURE[u] ?? []));
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => { set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]); setSaved(false); };
  return (
    <>
      {saved && <Banner tone="green">Saved.</Banner>}
      <Card className="text-sm text-zinc-600">Optional. Facilities whose residents speak your languages, or need these practices, will see you a little higher in their list. Leaving this blank never stops you being offered a shift.</Card>
      <Card>
        <Title>Languages you speak well, besides English</Title>
        <div className="grid grid-cols-2 gap-2 text-sm">
          {LANGUAGES.map((l) => <label key={l} className="flex items-center gap-2"><input type="checkbox" checked={langs.includes(l)} onChange={() => toggle(langs, setLangs, l)} className="size-4 accent-brand-600" />{l}</label>)}
        </div>
      </Card>
      <Card>
        <Title>Practices you know well</Title>
        <p className="mb-2 text-xs text-zinc-500">This is about what you know, from life, work or training. It isn&apos;t a question about your own background.</p>
        <div className="space-y-2 text-sm">
          {Object.entries(CULTURE_TAGS).map(([k, l]) => (
            <label key={k} className="flex items-start gap-2">
              <input type="checkbox" checked={culture.includes(k)} onChange={() => toggle(culture, setCulture, k)} className="mt-0.5 size-4 accent-brand-600" />
              <span>{l}{fromUnits.has(k) && <span className="block text-xs text-emerald-700">Already counted from your completed unit</span>}</span>
            </label>
          ))}
        </div>
      </Card>
      <Btn className="w-full py-3" onClick={() => { update((d) => { const x = d.workers.find((y) => y.id === w.id)!; x.languages = ["English", ...langs]; x.culturalKnowledge = culture; }); setSaved(true); }}>Save</Btn>
    </>
  );
}

const STATE_W = { unsent: ["Being sent by the RTO", "blue"], open: ["Waiting for your supervisor", "blue"], used: ["Received", "green"], expired: ["Link expired, ask the RTO to resend", "amber"] } as const;

export function ReferenceRequest({ db, update, w }: { db: Db; update: Update; w: Worker }) {
  const now = new Date();
  const mine = db.references.filter((r) => r.workerId === w.id).sort((a, b) => +b.createdAt - +a.createdAt);
  const [f, setF] = useState({ facilityId: "", facilityName: "", supervisorName: "", supervisorEmail: "", hours: String(w.placementHours || 120), consent: false });
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const submit = () => {
    const fac = db.facilities.find((x) => x.id === f.facilityId);
    const name = fac?.name ?? f.facilityName.trim();
    if (!name) return setMsg({ tone: "red", text: "Enter where you did your placement." });
    if (f.supervisorName.trim().length < 3) return setMsg({ tone: "red", text: "Enter your supervisor's name." });
    if (!/^\S+@\S+\.\S+$/.test(f.supervisorEmail)) return setMsg({ tone: "red", text: "Enter a valid email." });
    if (!f.consent) return setMsg({ tone: "red", text: "Tick the box to agree to share the reference." });
    update((d) => d.references.push({
      id: uid(), workerId: w.id, facilityId: fac?.id ?? null, facilityName: name, supervisorName: f.supervisorName.trim(), supervisorEmail: f.supervisorEmail.trim(),
      supervisorRole: null, placementHours: Number(f.hours) || 0, status: "REQUESTED", requestedBy: `worker:${w.id}`, linkIssuedAt: null, expiresAt: null,
      reliability: null, careQuality: null, teamwork: null, communication: null, wouldRehire: null, comment: null, submittedAt: null, createdAt: now,
    }));
    setMsg({ tone: "green", text: "Request sent. The RTO will check the details and send your supervisor a secure link." });
    setF({ ...f, supervisorName: "", supervisorEmail: "", consent: false });
  };
  return (
    <>
      {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
      {mine.length > 0 && (
        <>
          <Title>Your references</Title>
          {mine.map((r) => { const [label, tone] = STATE_W[linkState(r, now)]; return (
            <Card key={r.id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <div><p className="font-medium">{r.facilityName}</p><p className="text-xs text-zinc-500">{r.supervisorName} · {r.placementHours} h</p></div>
              <Pill tone={tone}>{label}</Pill>
            </Card>
          ); })}
          <p className="text-xs text-zinc-500">References are confidential between your supervisor, the RTO and facilities you&apos;re matched with.</p>
        </>
      )}
      <Title>Ask your placement supervisor</Title>
      <Card className="space-y-3 text-sm">
        <label className="block">Where you did your placement
          <select className={field} value={f.facilityId} onChange={(e) => setF({ ...f, facilityId: e.target.value })}>
            <option value="">Somewhere else (type below)</option>
            {db.facilities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        {!f.facilityId && <input className={field} placeholder="Name of the place" value={f.facilityName} onChange={(e) => setF({ ...f, facilityName: e.target.value })} />}
        <input className={field} placeholder="Supervisor's name" value={f.supervisorName} onChange={(e) => setF({ ...f, supervisorName: e.target.value })} />
        <input className={field} type="email" placeholder="Supervisor's work email" value={f.supervisorEmail} onChange={(e) => setF({ ...f, supervisorEmail: e.target.value })} />
        <label className="block">Placement hours<input className={field} type="number" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} className="mt-0.5 size-4 accent-brand-600" /><span>I agree that my supervisor&apos;s reference can be shown to facilities I&apos;m matched with.</span></label>
        <Btn className="w-full py-3" onClick={submit}>Send request</Btn>
      </Card>
    </>
  );
}

// ---------- Facility ----------
export function FacilityResidents({ db, update, facilityId }: { db: Db; update: Update; facilityId: string }) {
  const f = db.facilities.find((x) => x.id === facilityId)!;
  const [saved, setSaved] = useState(false);
  const toggle = (key: "residentLanguages" | "culturalNeeds", v: string) => {
    update((d) => { const x = d.facilities.find((y) => y.id === facilityId)!; x[key] = x[key].includes(v) ? x[key].filter((z) => z !== v) : [...x[key], v]; });
    setSaved(true);
  };
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {saved && <Banner tone="green">Saved. Shortlists now take this into account.</Banner>}
      <Card className="text-sm text-zinc-600">Tell us about the people you care for. Workers who speak their languages or know their customs move up your shortlists. This only ever adds to a worker&apos;s score; nobody is left out because of it.</Card>
      <Card>
        <Title>Languages many of your residents or clients speak</Title>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {LANGUAGES.map((l) => <label key={l} className="flex items-center gap-2"><input type="checkbox" checked={f.residentLanguages.includes(l)} onChange={() => toggle("residentLanguages", l)} className="size-4 accent-brand-600" />{l}</label>)}
        </div>
      </Card>
      <Card>
        <Title>Cultural and faith practices they often need</Title>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          {Object.entries(CULTURE_TAGS).map(([k, l]) => <label key={k} className="flex items-start gap-2"><input type="checkbox" checked={f.culturalNeeds.includes(k)} onChange={() => toggle("culturalNeeds", k)} className="mt-0.5 size-4 accent-brand-600" />{l}</label>)}
        </div>
      </Card>
    </div>
  );
}

export function ReferenceBlock({ r }: { r: Reference }) {
  return (
    <div className="mt-2">
      <p className="text-xs font-semibold text-zinc-500">Placement reference · {r.supervisorName}, {r.supervisorRole} at {r.facilityName} ({r.placementHours} h)</p>
      <p className="font-medium">{r.wouldRehire ? REHIRE_LABELS[r.wouldRehire] : ""}</p>
      <p className="flex flex-wrap gap-x-3 text-xs text-zinc-600">{(Object.keys(RATING_LABELS) as RatingKey[]).map((k) => <span key={k}>{RATING_LABELS[k]}: <b>{SCALE[r[k] ?? 0]}</b></span>)}</p>
      {r.comment && <p className="mt-1 text-xs italic text-zinc-600">&ldquo;{r.comment}&rdquo;</p>}
    </div>
  );
}

export function BadgeBlock({ w }: { w: Worker }) {
  const active = w.badges.filter((b) => !b.revokedAt);
  if (!active.length) return null;
  return (
    <div className="mt-2">
      <p className="text-xs font-semibold text-zinc-500">Skills signed off by trainers</p>
      {active.map((b) => <p key={b.id} className="text-xs text-zinc-600"><b>{b.label}</b> · {b.trainerName}{b.evidence ? `: ${b.evidence}` : ""}</p>)}
    </div>
  );
}

// ---------- Supervisor (opened from the RTO console in the demo; by emailed link in the real app) ----------
export function SupervisorForm({ db, update, refId, done }: { db: Db; update: Update; refId: string; done: () => void }) {
  const r = db.references.find((x) => x.id === refId)!;
  const w = db.workers.find((x) => x.id === r.workerId)!;
  const first = w.name.split(" ")[0];
  const [a, setA] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<null | "sent" | "declined">(null);
  if (sent || linkState(r, new Date()) !== "open") {
    return (
      <main className="mx-auto max-w-lg space-y-4 p-4 py-8">
        <Card>
          <h1 className="text-lg font-semibold">{sent === "sent" ? "Thank you" : sent === "declined" ? "Thanks for letting us know" : "This link no longer works"}</h1>
          <p className="mt-1 text-sm text-zinc-600">{sent === "sent" ? "Your reference has been sent to the RTO." : sent === "declined" ? "We've told the RTO you can't give a reference." : "It may have been used already or expired."}</p>
        </Card>
        <Btn onClick={done}>Back to the RTO console</Btn>
      </main>
    );
  }
  const keys = Object.keys(RATING_LABELS) as RatingKey[];
  const submit = () => {
    if (keys.some((k) => !a[k]) || !a.wouldRehire) return setErr("Answer every question.");
    if ((a.role ?? "").trim().length < 2) return setErr("Enter your role");
    if (a.confirm !== "on") return setErr("Confirm you supervised this student");
    update((d) => {
      const x = d.references.find((y) => y.id === refId)!;
      Object.assign(x, { status: "SUBMITTED", reliability: +a.reliability, careQuality: +a.careQuality, teamwork: +a.teamwork, communication: +a.communication, wouldRehire: a.wouldRehire, comment: a.comment?.trim() || null, supervisorRole: a.role.trim(), submittedAt: new Date() });
      notify(d, x.workerId, "reference", "Placement reference received", `${x.supervisorName} at ${x.facilityName} has sent your reference.`);
    });
    setSent("sent");
  };
  const choice = (name: string, v: string, label: string) => (
    <button type="button" onClick={() => setA({ ...a, [name]: v })} className={`rounded-lg border px-1 py-2 text-xs ${a[name] === v ? "border-brand-600 bg-brand-50 font-semibold" : "border-zinc-300 bg-white"}`}>{label}</button>
  );
  return (
    <main className="mx-auto max-w-lg space-y-4 p-4 py-8">
      <Banner tone="amber">Demo: this is what the supervisor sees when they open the emailed link on their phone. No login needed.</Banner>
      <Card>
        <p className="text-xs font-semibold uppercase text-brand-600">Placement reference</p>
        <h1 className="text-lg font-semibold">{w.name}</h1>
        <p className="text-sm text-zinc-600">{r.placementHours} hour placement at {r.facilityName}. Requested from {r.supervisorName}. About 2 minutes.</p>
      </Card>
      {err && <Banner tone="red">{err}</Banner>}
      <Card className="space-y-4">
        {keys.map((k) => (
          <div key={k}><p className="text-sm font-medium">{RATING_LABELS[k]}</p><div className="mt-1 grid grid-cols-4 gap-1">{[1, 2, 3, 4].map((n) => <React.Fragment key={n}>{choice(k, String(n), SCALE[n])}</React.Fragment>)}</div></div>
        ))}
        <div><p className="text-sm font-medium">Would you hire {first} if you had a vacancy?</p><div className="mt-1 grid grid-cols-3 gap-1">{choice("wouldRehire", "YES", "Yes")}{choice("wouldRehire", "UNSURE", "Not sure")}{choice("wouldRehire", "NO", "No")}</div></div>
        <label className="block text-sm font-medium">Anything a future employer should know? (optional)<textarea rows={3} className={field} value={a.comment ?? ""} onChange={(e) => setA({ ...a, comment: e.target.value })} /></label>
        <label className="block text-sm font-medium">Your role<input className={field} placeholder="e.g. Clinical nurse educator" value={a.role ?? ""} onChange={(e) => setA({ ...a, role: e.target.value })} /></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={a.confirm === "on"} onChange={(e) => setA({ ...a, confirm: e.target.checked ? "on" : "" })} className="mt-0.5 size-4 accent-brand-600" /><span>I supervised {first} on this placement. {first} has agreed this reference is shared with facilities they&apos;re matched with.</span></label>
        <Btn className="w-full py-3" onClick={submit}>Send reference</Btn>
      </Card>
      <p className="text-center"><button className="text-xs text-zinc-500 underline" onClick={() => { update((d) => { d.references.find((y) => y.id === refId)!.status = "DECLINED"; }); setSent("declined"); }}>I can&apos;t give a reference for this student</button></p>
    </main>
  );
}

// ---------- RTO ----------
export function RtoBadges({ db, update }: { db: Db; update: Update }) {
  const [f, setF] = useState({ workerId: "", skill: "", trainer: "", evidence: "", observed: false });
  const [msg, setMsg] = useState<{ tone: "green" | "red" | "amber"; text: string } | null>(null);
  const workers = [...db.workers].sort((a, b) => a.name.localeCompare(b.name));
  const all = db.workers.flatMap((w) => w.badges.map((b) => ({ w, b }))).sort((x, y) => +y.b.verifiedAt - +x.b.verifiedAt);
  const award = () => {
    const w = db.workers.find((x) => x.id === f.workerId);
    if (!w) return setMsg({ tone: "red", text: "Choose a student." });
    const { errors, notes } = checkBadge({ unitsCompleted: w.unitsCompleted, badges: w.badges }, { skill: f.skill, trainerName: f.trainer, evidence: f.evidence, observed: f.observed });
    if (errors.length) return setMsg({ tone: "red", text: errors.join(" ") });
    update((d) => {
      const x = d.workers.find((y) => y.id === w.id)!;
      x.badges.push({ id: uid(), skill: f.skill, label: SKILL_LABELS[f.skill], trainerName: f.trainer.trim(), evidence: f.evidence.trim(), unitCode: unitForSkill(f.skill), verifiedAt: new Date(), revokedAt: null, revokedReason: null });
      notify(d, w.id, "badge", `New badge: ${SKILL_LABELS[f.skill]}`, `${f.trainer.trim()} signed off your ${SKILL_LABELS[f.skill].toLowerCase()} skills. Facilities will see it on your profile.`);
    });
    setMsg({ tone: "green", text: `Badge awarded: ${SKILL_LABELS[f.skill]} for ${w.name}. ${notes.join(" ")}` });
    setF({ ...f, skill: "", evidence: "", observed: false });
  };
  const [withdrawing, setWithdrawing] = useState<{ bid: string; reason: string } | null>(null);
  const withdraw = (wid: string) => {
    if (!withdrawing || withdrawing.reason.trim().length < 5) return setMsg({ tone: "red", text: "Give a reason of at least 5 characters." });
    update((d) => { const b = d.workers.find((y) => y.id === wid)!.badges.find((x) => x.id === withdrawing.bid)!; b.revokedAt = new Date(); b.revokedReason = withdrawing.reason.trim(); });
    setWithdrawing(null);
    setMsg({ tone: "green", text: "Badge withdrawn. It no longer counts in matching." });
  };
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-2">
        {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
        <Card>
          <Title>Sign off a practical skill</Title>
          <div className="space-y-3 text-sm">
            <label className="block">Student<select id="badge-worker" className={field} value={f.workerId} onChange={(e) => setF({ ...f, workerId: e.target.value })}><option value="">Choose…</option>{workers.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.studentId})</option>)}</select></label>
            <label className="block">Skill<select id="badge-skill" className={field} value={f.skill} onChange={(e) => setF({ ...f, skill: e.target.value })}><option value="">Choose…</option>{Object.entries(SKILL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}{unitForSkill(k) ? ` (${unitForSkill(k)})` : ""}</option>)}</select></label>
            <label className="block">Trainer<input id="badge-trainer" className={field} placeholder="Your full name" value={f.trainer} onChange={(e) => setF({ ...f, trainer: e.target.value })} /></label>
            <label className="block">How you assessed it<textarea id="badge-evidence" rows={3} className={field} placeholder="e.g. Observed a two-person hoist transfer in the simulation lab." value={f.evidence} onChange={(e) => setF({ ...f, evidence: e.target.value })} /></label>
            <label className="flex items-start gap-2"><input type="checkbox" checked={f.observed} onChange={(e) => setF({ ...f, observed: e.target.checked })} className="mt-0.5 size-4 accent-brand-600" /><span>I watched this student perform the skill safely and to the standard of the unit.</span></label>
            <Btn className="w-full" onClick={award}>Award badge</Btn>
            <p className="text-xs text-zinc-500">Badges count fully in matching. A completed unit on its own counts most of the way. Needs at least {MIN_EVIDENCE_CHARS} characters of evidence.</p>
          </div>
        </Card>
      </div>
      <Card className="p-0 lg:col-span-3">
        <div className="border-b border-black/5 px-4 py-3"><h2 className="font-semibold">Badges ({all.filter((x) => !x.b.revokedAt).length} in use)</h2></div>
        <ul className="divide-y divide-black/5">
          {all.map(({ w, b }) => (
            <li key={b.id} className={`flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm ${b.revokedAt ? "opacity-60" : ""}`}>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{w.name} · {b.label}</p>
                <p className="text-xs text-zinc-500">{b.trainerName}, {fmtDay(b.verifiedAt)}{b.unitCode ? ` · ${b.unitCode}` : ""}</p>
                {b.evidence && <p className="text-xs text-zinc-600">{b.evidence}</p>}
              </div>
              {b.revokedAt ? <Pill>Withdrawn: {b.revokedReason}</Pill> : withdrawing?.bid === b.id ? (
                <span className="flex gap-1">
                  <input autoFocus placeholder="Reason" value={withdrawing.reason} onChange={(e) => setWithdrawing({ bid: b.id, reason: e.target.value })} className="rounded border border-zinc-300 px-2 py-1 text-xs" />
                  <Btn variant="secondary" className="px-2 py-1 text-xs" onClick={() => withdraw(w.id)}>Withdraw</Btn>
                </span>
              ) : <Btn variant="ghost" className="px-2 py-1 text-xs" onClick={() => setWithdrawing({ bid: b.id, reason: "" })}>Withdraw</Btn>}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

const TONE_R = { unsent: "amber", open: "blue", used: "green", expired: "grey" } as const;
const LABEL_R = { unsent: "Needs a link", open: "Waiting for supervisor", used: "Received", expired: "Link expired" } as const;

export function RtoReferences({ db, update, openSupervisor }: { db: Db; update: Update; openSupervisor: (id: string) => void }) {
  const now = new Date();
  const order = { unsent: 0, expired: 1, open: 2, used: 3 };
  const rows = db.references.map((r) => ({ r, state: linkState(r, now), w: db.workers.find((x) => x.id === r.workerId)! })).sort((a, b) => order[a.state] - order[b.state] || +b.r.createdAt - +a.r.createdAt);
  const issue = (id: string) => update((d) => {
    const r = d.references.find((x) => x.id === id)!;
    r.linkIssuedAt = new Date(); r.expiresAt = new Date(Date.now() + REFERENCE_LINK_DAYS * 86_400_000);
  });
  return (
    <Card className="p-0">
      <div className="border-b border-black/5 px-4 py-3">
        <h2 className="font-semibold">Placement references</h2>
        <p className="text-xs text-zinc-500">Students ask from the app; you check the supervisor&apos;s details and issue the link, so a student can never fill in their own. Links work once and expire after {REFERENCE_LINK_DAYS} days. In the real app you copy the link into an email (automatic emails come in milestone 5); here you can open the supervisor&apos;s form directly.</p>
      </div>
      <ul className="divide-y divide-black/5">
        {rows.map(({ r, state, w }) => (
          <li key={r.id} className="px-4 py-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium">{w.name} <span className="text-zinc-500">· {r.facilityName}</span></p>
                <p className="text-xs text-zinc-500">{r.supervisorName} ({r.supervisorEmail}) · {r.placementHours} h · asked by {r.requestedBy.startsWith("worker") ? "student" : "RTO"}</p>
              </div>
              <div className="flex items-center gap-2">
                <Pill tone={TONE_R[state]}>{LABEL_R[state]}</Pill>
                {(state === "unsent" || state === "expired") && r.status === "REQUESTED" && <Btn className="px-2 py-1 text-xs" onClick={() => issue(r.id)}>Issue link</Btn>}
                {state === "open" && <Btn variant="secondary" className="px-2 py-1 text-xs" onClick={() => openSupervisor(r.id)}>Open as supervisor</Btn>}
              </div>
            </div>
            {r.status === "SUBMITTED" && <div className="mt-2 rounded-lg bg-zinc-50 p-2"><ReferenceBlock r={r} /></div>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function RtoRefreshers({ db, update }: { db: Db; update: Update }) {
  const now = new Date();
  const [msg, setMsg] = useState<string | null>(null);
  const sent = new Set(db.notifications.map((n) => n.dedupeKey));
  const expiring = db.workers.flatMap((w) => {
    const latest = new Map<string, Worker["credentials"][number]>();
    for (const c of w.credentials) if (c.status === "VERIFIED" && (!latest.has(c.type) || (c.expiresAt ?? new Date(8.64e15)) > (latest.get(c.type)!.expiresAt ?? new Date(8.64e15)))) latest.set(c.type, c);
    const soon = expiringSoon([...latest.values()], now, 60) as Worker["credentials"];
    const lapsed = [...latest.values()].filter((c) => c.expiresAt && c.expiresAt < now && daysUntil(c.expiresAt, now) >= -30);
    return [...lapsed, ...soon].map((c) => ({ w, c, booked: bookedRefresher(db, w.id, c.type, now) }));
  }).sort((a, b) => +a.c.expiresAt! - +b.c.expiresAt!);
  const sessions = [...db.refresherSessions].sort((a, b) => +a.startsAt - +b.startsAt);
  const mark = (bid: string, attended: boolean) => update((d) => {
    const b = d.refresherBookings.find((x) => x.id === bid)!;
    const s = d.refresherSessions.find((x) => x.id === b.sessionId)!;
    b.status = attended ? "ATTENDED" : "NO_SHOW";
    if (attended) {
      const exp = renewedExpiry(s.credentialType, s.endsAt)!;
      d.workers.find((w) => w.id === b.workerId)!.credentials.push({ id: uid(), type: s.credentialType, status: "VERIFIED", expiresAt: exp, number: `RTO-${bid.slice(-6).toUpperCase()}`, verifiedBy: "RTO record" });
      notify(d, b.workerId, "refresher", `${CREDENTIAL_LABELS[s.credentialType]} renewed`, `Your wallet now shows it valid until ${fmtDay(exp)}.`);
    }
  });
  return (
    <div className="space-y-6">
      {msg && <Banner tone="green">{msg}</Banner>}
      <Card className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/5 px-4 py-3">
          <div>
            <h2 className="font-semibold">Expiring in the next 60 days</h2>
            <p className="text-xs text-zinc-500">Reminders go out automatically at 60, 30 and 7 days and on the day it lapses. They pause once a refresher is booked.</p>
          </div>
          <Btn variant="secondary" onClick={() => { const n = runSweep(structuredClone(db)); update((d) => { runSweep(d); }); setMsg(`Reminder sweep done: ${n} new alert${n === 1 ? "" : "s"} sent.`); }}>Run reminders now</Btn>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-zinc-500"><tr><th className="px-4 py-2">Student</th><th className="px-4 py-2">Credential</th><th className="px-4 py-2">Expires</th><th className="px-4 py-2">Reminder</th><th className="px-4 py-2">Refresher</th></tr></thead>
            <tbody>
              {expiring.length === 0 && <tr><td colSpan={5} className="px-4 py-3 text-zinc-500">Nothing expiring soon.</td></tr>}
              {expiring.map(({ w, c, booked }) => {
                const d = daysUntil(c.expiresAt!, now);
                const stage = alertStage(c.expiresAt!, now);
                return (
                  <tr key={c.id} className="border-t border-black/5">
                    <td className="px-4 py-2 font-medium">{w.name}</td>
                    <td className="px-4 py-2">{CREDENTIAL_LABELS[c.type]}</td>
                    <td className="px-4 py-2"><Pill tone={d < 0 ? "red" : d <= 30 ? "amber" : "grey"}>{d < 0 ? `Lapsed ${-d}d ago` : `In ${d} days`}</Pill></td>
                    <td className="px-4 py-2 text-xs text-zinc-500">{stage !== null && sent.has(`expiry:${c.id}:${stage}`) ? (stage === 0 ? "Expiry notice sent" : `${stage}-day reminder sent`) : booked ? "Paused, booked" : "Due on next run"}</td>
                    <td className="px-4 py-2 text-xs">{booked ? <Pill tone="green">Booked {fmtDay(booked.s.startsAt)}</Pill> : RENEWABLE[c.type] ? <span className="text-amber-800">Not booked</span> : <span className="text-zinc-400">Renewed outside the RTO</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="space-y-3">
        <Title>Refresher sessions</Title>
        {sessions.map((s) => {
          const bs = db.refresherBookings.filter((b) => b.sessionId === s.id && b.status !== "CANCELLED");
          return (
            <Card key={s.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p className="font-semibold">{RENEWABLE[s.credentialType]?.course}</p><p className="text-sm text-zinc-600">{fmtShift(s.startsAt, s.endsAt)} · {s.location}</p></div>
                <Pill>{bs.length} of {s.capacity} places</Pill>
              </div>
              {bs.length > 0 && (
                <ul className="mt-2 divide-y divide-black/5 text-sm">
                  {bs.map((b) => (
                    <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                      <span>{db.workers.find((w) => w.id === b.workerId)!.name}</span>
                      {b.status === "BOOKED" ? (
                        <span className="flex items-center gap-1">
                          <span className="text-xs text-zinc-400">Demo: mark now</span>
                          <Btn className="px-2 py-1 text-xs" onClick={() => mark(b.id, true)}>Attended</Btn>
                          <Btn variant="secondary" className="px-2 py-1 text-xs" onClick={() => mark(b.id, false)}>Didn&apos;t attend</Btn>
                        </span>
                      ) : <Pill tone={b.status === "ATTENDED" ? "green" : "red"}>{b.status === "ATTENDED" ? "Attended, wallet updated" : "Didn't attend"}</Pill>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          );
        })}
        <p className="text-xs text-zinc-500">In the real app attendance can only be marked once the session has started, and RTO staff can add new sessions here.</p>
      </div>
    </div>
  );
}
