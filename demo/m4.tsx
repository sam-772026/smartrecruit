/**
 * Milestone 4 screens for the clickable demo: workers add checks, the ops review queue, the student
 * record import and the outcomes report. Same rules as the app (src/lib), with the in-browser store.
 */
import React, { useMemo, useState } from "react";
import { CREDENTIAL_LABELS, type CredentialType } from "../src/lib/compliance";
import { CHECK_RULES, WORKER_ADDABLE, normaliseNumber, validateCheck } from "../src/lib/integrations/checks";
import { KIND_LABELS, credentialDecisionErrors, dueAt, interviewDecisionErrors, queueOrder, slaState, type ReviewBand, type TaskKind } from "../src/lib/ops";
import { parseStudentRecords, planImport, type PlannedChange } from "../src/lib/integrations/sms-import";
import { SAMPLE_CHECKS_CSV, SAMPLE_RESULTS_CSV } from "../src/lib/integrations/sample-import";
import { parseCheckRecords, planCheckImport, type PlannedCheck } from "../src/lib/integrations/checks-import";
import { computeOutcomes, outcomesCsv } from "../src/lib/outcomes";
import { BAND_LABELS, QUESTIONS, type InterviewResult, type InterviewRole } from "../src/lib/ai/rubric";
import { readiness } from "../src/lib/compliance";
import { fmtDay, parseSydneyLocal } from "../src/lib/time";
import { toMatchWorker, uid, type Db, type ReviewTask, type Worker } from "./store";
import { Banner, Btn, Card, Pill, Title } from "./ui";

type Update = (fn: (d: Db) => void) => void;
const field = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";
const ME = "K. Morgan";
const H = 3_600_000;

const notify = (d: Db, workerId: string, title: string, body: string) =>
  d.notifications.push({ id: uid(), workerId, kind: "review", title, body, dedupeKey: null, createdAt: new Date(), readAt: null });

export function openTask(d: Db, kind: TaskKind, subjectId: string, workerId: string, reason: string, now = new Date()) {
  if (d.reviewTasks.some((t) => t.kind === kind && t.subjectId === subjectId && t.status === "OPEN")) return;
  d.reviewTasks.push({ id: uid(), kind, subjectId, workerId, reason, status: "OPEN", createdAt: now, dueAt: dueAt(kind, now), claimedBy: null, claimedAt: null, outcome: null, note: null, closedBy: null, closedAt: null });
}

const closeTask = (d: Db, id: string, outcome: string, note: string | null) =>
  Object.assign(d.reviewTasks.find((t) => t.id === id)!, { status: "DONE", outcome, note, closedBy: ME, closedAt: new Date() });

export const addableFor = (w: Worker): CredentialType[] =>
  WORKER_ADDABLE.filter((t) => t !== "VISA_WORK_RIGHTS" || w.visaType === "STUDENT" || w.visaType === "OTHER_WORK_VISA");

// ---------- Worker: add a check ----------
export function AddCheck({ update, w, type, done }: { update: Update; w: Worker; type: CredentialType; done: () => void }) {
  const rule = CHECK_RULES[type];
  const [number, setNumber] = useState("");
  const [exp, setExp] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [sent, setSent] = useState(false);
  const pending = w.credentials.find((c) => c.type === type && c.status === "PENDING");

  if (sent) {
    return (
      <Card className="space-y-2 text-sm">
        <p className="text-lg font-semibold">Sent for checking</p>
        <p>Our team checks it against {rule.register?.name ?? "the issuing body"}, usually within a day. We&apos;ll let you know here.</p>
        <p className="text-zinc-500">Demo: sign in as CareMatch ops from the home screen to verify it.</p>
        <Btn className="w-full" onClick={done}>Back to my wallet</Btn>
      </Card>
    );
  }
  const submit = () => {
    const n = normaliseNumber(number);
    const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(exp) ? parseSydneyLocal(`${exp}T23:59`) : null;
    const e = validateCheck(type, { number: n, expiresAt }, new Date());
    if (!consent) e.push("Tick the box so we can check it with the issuing body.");
    setErrors(e);
    if (e.length) return;
    update((d) => {
      const wk = d.workers.find((x) => x.id === w.id)!;
      for (const p of wk.credentials.filter((c) => c.type === type && c.status === "PENDING")) {
        const t = d.reviewTasks.find((x) => x.subjectId === p.id && x.status === "OPEN");
        if (t) Object.assign(t, { status: "DONE", outcome: "replaced", closedBy: `worker:${w.id}`, closedAt: new Date() });
      }
      wk.credentials = wk.credentials.filter((c) => !(c.type === type && c.status === "PENDING"));
      const id = uid();
      wk.credentials.push({ id, type, status: "PENDING", number: n, expiresAt, verifiedBy: null, createdAt: new Date(), addedBy: "worker", reviewNote: null });
      openTask(d, "CREDENTIAL", id, w.id, `New ${CREDENTIAL_LABELS[type]} to verify`);
    });
    setSent(true);
  };
  return (
    <div className="space-y-4">
      {pending && <Banner tone="amber">You sent one on {fmtDay(pending.createdAt ?? new Date())} that we haven&apos;t checked yet. Sending again replaces it.</Banner>}
      {errors.length > 0 && <Banner tone="red">{errors.join(" ")}</Banner>}
      <Card className="space-y-3 text-sm">
        <label className="block font-medium">{rule.numberLabel}
          <input value={number} onChange={(e) => setNumber(e.target.value)} className={field} placeholder={rule.numberHint} autoComplete="off" />
        </label>
        {rule.needsExpiry && (
          <label className="block font-medium">Expiry date
            <input type="date" value={exp} onChange={(e) => setExp(e.target.value)} className={field} />
          </label>
        )}
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-brand-600" />
          <span>I agree to CareMatch checking this with {rule.register?.name ?? "the issuing body"}.</span>
        </label>
        <Btn className="w-full py-3" onClick={submit}>Send for checking</Btn>
        <button className="text-xs text-brand-700 underline" onClick={() => { setNumber(SAMPLE_NUMBERS[type] ?? ""); setExp(new Date(Date.now() + 2 * 365 * 86_400_000).toISOString().slice(0, 10)); setConsent(true); }}>Fill example</button>
      </Card>
      <p className="text-xs text-zinc-500">It counts for shifts once we&apos;ve confirmed it. We only keep the number and expiry, not a copy of the document.</p>
    </div>
  );
}

const SAMPLE_NUMBERS: Partial<Record<CredentialType, string>> = {
  NDIS_SCREENING: "1-ABC2345", POLICE_CHECK: "NPC-482913", WWCC: "WWC1234567E", AHPRA: "NMW0001234567", VISA_WORK_RIGHTS: "0123456789012",
  FIRST_AID: "HLTAID011-88231", CPR: "HLTAID009-88231", FLU_VACCINE: "AIR-2026",
};

// ---------- Ops review queue ----------
const SLA_TONE = { overdue: "red", "due-soon": "amber", ok: "grey" } as const;
const ago = (d: Date, now: Date) => { const h = Math.round((now.getTime() - d.getTime()) / H); return h < 1 ? `${Math.max(0, Math.round((now.getTime() - d.getTime()) / 60000))} min` : `${h} h`; };
const slaText = (t: ReviewTask, now: Date) => {
  const s = slaState(t.dueAt, now);
  const h = Math.max(1, Math.round(Math.abs(t.dueAt.getTime() - now.getTime()) / H));
  return s === "overdue" ? `Overdue by ${h} h` : `Due in ${h} h`;
};

export function OpsConsole({ db, update }: { db: Db; update: Update }) {
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<"queue" | "done">("queue");
  const [flash, setFlash] = useState<string | null>(null);
  const now = new Date();
  const tasks = queueOrder(db.reviewTasks.filter((t) => t.status === "OPEN"), ME);
  const doneToday = db.reviewTasks.filter((t) => t.status === "DONE" && t.closedBy === ME && t.closedAt && now.getTime() - t.closedAt.getTime() < 24 * H);
  const worker = (id: string) => db.workers.find((w) => w.id === id);
  const task = open ? db.reviewTasks.find((t) => t.id === open) : null;
  const finish = (msg: string) => { setOpen(null); setFlash(msg); window.scrollTo(0, 0); };

  return (
    <div>
      <header className="border-b border-black/5 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-4 py-3">
          <div><p className="text-xs font-semibold text-brand-600">CareMatch · Ops</p><p className="font-semibold">Review queue · {ME}</p></div>
          <nav className="flex gap-1">
            {([["queue", "Queue"], ["done", "Done today"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => { setView(k); setOpen(null); }} className={`rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 ${view === k && !open ? "bg-zinc-100 text-ink" : "text-zinc-600"}`}>{l}</button>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        {flash && !task && <Banner tone="green">Done: {flash}. Next item is at the top of the queue.</Banner>}
        {task ? (
          <TaskView db={db} update={update} task={task} back={() => setOpen(null)} finish={finish} />
        ) : view === "done" ? (
          <Card className="p-0">
            <div className="border-b border-black/5 px-4 py-3 font-semibold">Done in the last 24 hours</div>
            {doneToday.length === 0 ? <p className="p-4 text-sm text-zinc-500">Nothing yet.</p> : doneToday.map((t) => (
              <div key={t.id} className="flex justify-between border-t border-black/5 px-4 py-3 text-sm first:border-0">
                <span>{worker(t.workerId)?.name} · {KIND_LABELS[t.kind]}</span><span className="text-zinc-500">{t.outcome?.replace("band:", "")}</span>
              </div>
            ))}
          </Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-4">
              {(Object.keys(KIND_LABELS) as TaskKind[]).map((k) => (
                <Card key={k}><p className="text-sm text-zinc-500">{KIND_LABELS[k]}</p><p className="text-2xl font-bold">{tasks.filter((t) => t.kind === k).length}</p><p className="text-xs text-zinc-400">Target: within {k === "CREDENTIAL" ? 24 : 48} h</p></Card>
              ))}
              <Card className={tasks.some((t) => slaState(t.dueAt, now) === "overdue") ? "border-rose-200" : ""}><p className="text-sm text-zinc-500">Overdue</p><p className="text-2xl font-bold">{tasks.filter((t) => slaState(t.dueAt, now) === "overdue").length}</p></Card>
            </div>
            <Card className="p-0">
              <div className="border-b border-black/5 px-4 py-3 font-semibold">Open items</div>
              {tasks.length === 0 && <p className="p-4 text-sm text-zinc-500">The queue is empty. Add a check as a worker to see one arrive.</p>}
              {tasks.map((t) => {
                const w = worker(t.workerId);
                return (
                  <button key={t.id} onClick={() => { setOpen(t.id); setFlash(null); }} className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-black/5 px-4 py-3 text-left text-sm first:border-0 hover:bg-zinc-50">
                    <div><p className="font-medium">{t.reason}</p><p className="text-xs text-zinc-500">{w?.name} ({w?.studentId}) · {KIND_LABELS[t.kind]} · waiting {ago(t.createdAt, now)}{t.claimedBy ? ` · ${t.claimedBy} reviewing` : ""}</p></div>
                    <Pill tone={SLA_TONE[slaState(t.dueAt, now)]}>{slaText(t, now)}</Pill>
                  </button>
                );
              })}
            </Card>
          </>
        )}
      </main>
    </div>
  );
}

function TaskView({ db, update, task, back, finish }: { db: Db; update: Update; task: ReviewTask; back: () => void; finish: (m: string) => void }) {
  const w = db.workers.find((x) => x.id === task.workerId)!;
  const mine = task.claimedBy === ME;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4">
        <Card>
          <p className="text-xs font-semibold uppercase text-zinc-500">{KIND_LABELS[task.kind]}</p>
          <p className="text-lg font-semibold">{w.name}</p>
          <p className="text-sm text-zinc-500">{w.studentId} · {w.suburb} · {w.visaType === "STUDENT" ? "student visa" : w.visaType.toLowerCase().replace(/_/g, " ")}</p>
          <p className="mt-2 text-sm">{task.reason}</p>
          <p className="text-xs text-zinc-500">Opened {fmtDay(task.createdAt)} · due {fmtDay(task.dueAt)}</p>
          <div className="mt-3 flex gap-2">
            {mine
              ? <Btn variant="secondary" onClick={() => update((d) => Object.assign(d.reviewTasks.find((t) => t.id === task.id)!, { claimedBy: null, claimedAt: null }))}>Put back in the queue</Btn>
              : <Btn onClick={() => update((d) => Object.assign(d.reviewTasks.find((t) => t.id === task.id)!, { claimedBy: ME, claimedAt: new Date() }))}>Start reviewing</Btn>}
            <Btn variant="ghost" onClick={back}>← Queue</Btn>
          </div>
        </Card>
        <Card>
          <Title>Wallet</Title>
          <ul className="space-y-1 text-sm">{w.credentials.map((c) => (
            <li key={c.id} className="flex justify-between gap-2"><span>{CREDENTIAL_LABELS[c.type]}</span><Pill tone={c.status === "VERIFIED" ? "green" : c.status === "PENDING" ? "blue" : "red"}>{c.status.toLowerCase()}{c.expiresAt ? ` · ${fmtDay(c.expiresAt)}` : ""}</Pill></li>
          ))}</ul>
        </Card>
      </div>
      <div className="space-y-4 lg:col-span-2">
        {task.kind === "CREDENTIAL" && <CredentialReview db={db} update={update} task={task} canAct={mine} finish={finish} />}
        {task.kind === "INTERVIEW" && <InterviewReview db={db} update={update} task={task} canAct={mine} finish={finish} />}
        {task.kind === "VIDEO" && <VideoReview db={db} update={update} task={task} canAct={mine} finish={finish} />}
      </div>
    </div>
  );
}

type ReviewProps = { db: Db; update: Update; task: ReviewTask; canAct: boolean; finish: (m: string) => void };

function CredentialReview({ db, update, task, canAct, finish }: ReviewProps) {
  const w = db.workers.find((x) => x.id === task.workerId)!;
  const c = w.credentials.find((x) => x.id === task.subjectId);
  const [number, setNumber] = useState(c?.number ?? "");
  const [exp, setExp] = useState(c?.expiresAt ? c.expiresAt.toISOString().slice(0, 10) : "");
  const [conditions, setConditions] = useState("");
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  if (!c || c.status !== "PENDING") return <Card><p className="text-sm">This check has changed since the task opened.</p></Card>;
  const rule = CHECK_RULES[c.type];
  const label = CREDENTIAL_LABELS[c.type];

  const verify = () => {
    const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(exp) ? parseSydneyLocal(`${exp}T23:59`) : null;
    const e = credentialDecisionErrors({ action: "verify", number: normaliseNumber(number), expiresAt, checkedRegister: checked, conditions }, rule.needsExpiry, new Date());
    setErrors(e);
    if (e.length) return;
    update((d) => {
      const x = d.workers.find((y) => y.id === w.id)!.credentials.find((y) => y.id === c.id)!;
      Object.assign(x, { status: "VERIFIED", number: normaliseNumber(number), expiresAt, verifiedBy: `Ops: ${ME}`, conditions: conditions || null, reviewNote: null, issuedAt: x.issuedAt ?? new Date() });
      notify(d, w.id, `${label} confirmed`, "It's in your wallet and counts for shifts now.");
      closeTask(d, task.id, "verified", conditions || null);
    });
    finish(label);
  };
  const refuse = (action: "reject" | "more-info") => {
    const e = credentialDecisionErrors({ action, reason }, rule.needsExpiry, new Date());
    setErrors(e);
    if (e.length) return;
    update((d) => {
      const x = d.workers.find((y) => y.id === w.id)!.credentials.find((y) => y.id === c.id)!;
      Object.assign(x, { status: "REJECTED", reviewNote: reason.trim() });
      notify(d, w.id, action === "reject" ? `We couldn't confirm your ${label}` : `We need a bit more on your ${label}`, reason.trim());
      closeTask(d, task.id, action, reason.trim());
    });
    finish(label);
  };

  return (
    <>
      {errors.length > 0 && <Banner tone="red">{errors.join(" ")}</Banner>}
      <Card className="text-sm">
        <Title>{label}</Title>
        <dl className="grid grid-cols-2 gap-y-1">
          <dt className="text-zinc-500">Number given</dt><dd className="font-mono">{c.number}</dd>
          {c.expiresAt && <><dt className="text-zinc-500">Expiry given</dt><dd>{fmtDay(c.expiresAt)}</dd></>}
          <dt className="text-zinc-500">Added by</dt><dd>{c.addedBy ?? "worker"}{c.createdAt ? ` on ${fmtDay(c.createdAt)}` : ""}</dd>
        </dl>
        <p className="mt-3 font-semibold">How to check it</p>
        {rule.register && <a href={rule.register.url} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline">{rule.register.name} ↗</a>}
        <ol className="mt-1 list-decimal pl-5">{rule.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        <p className="mt-2 text-xs text-zinc-500">Automation: {rule.apiPath}</p>
      </Card>
      {canAct ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="space-y-3 text-sm">
            <Title>Confirm it</Title>
            <label className="block">Number as shown on the register<input value={number} onChange={(e) => setNumber(e.target.value)} className={field} /></label>
            {rule.needsExpiry && <label className="block">Expiry as shown<input type="date" value={exp} onChange={(e) => setExp(e.target.value)} className={field} /></label>}
            {c.type === "VISA_WORK_RIGHTS" && <label className="block">Work conditions<input value={conditions} onChange={(e) => setConditions(e.target.value)} placeholder="e.g. 8105" className={field} /></label>}
            <label className="flex items-start gap-2"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 size-4 accent-brand-600" /><span>I checked this against the official source just now.</span></label>
            <Btn className="w-full" onClick={verify}>Mark verified</Btn>
          </Card>
          <Card className="space-y-3 text-sm">
            <Title>Can&apos;t confirm</Title>
            <label className="block">Message to the worker<textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} className={field} placeholder="e.g. The number doesn't match the register. Please check your clearance letter and send it again." /></label>
            <div className="flex gap-2">
              <Btn variant="secondary" className="flex-1" onClick={() => refuse("more-info")}>Ask for more</Btn>
              <Btn variant="secondary" className="flex-1 text-rose-700" onClick={() => refuse("reject")}>Reject</Btn>
            </div>
          </Card>
        </div>
      ) : <p className="text-sm text-zinc-500">Press Start reviewing to record a decision.</p>}
    </>
  );
}

function InterviewReview({ db, update, task, canAct, finish }: ReviewProps) {
  const it = db.interviews.find((x) => x.id === task.subjectId);
  const [band, setBand] = useState<ReviewBand | "">((it?.band as ReviewBand) ?? "");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  if (!it) return <Card><p className="text-sm">This interview no longer exists.</p></Card>;
  const r = it.result as InterviewResult | null;
  const qs = QUESTIONS[it.role as InterviewRole];
  const save = () => {
    const e = interviewDecisionErrors({ band, note });
    setErrors(e);
    if (e.length) return;
    update((d) => {
      Object.assign(d.interviews.find((x) => x.id === it.id)!, { band, status: "COMPLETED", reviewedBy: `Ops: ${ME}`, reviewNote: note.trim() });
      d.workers.find((x) => x.id === task.workerId)!.interviewDone = true;
      closeTask(d, task.id, `band:${band}`, note.trim());
    });
    finish(`Interview: ${BAND_LABELS[band as ReviewBand]}`);
  };
  return (
    <>
      {errors.length > 0 && <Banner tone="red">{errors.join(" ")}</Banner>}
      <Card className="text-sm">
        <Title>Answers</Title>
        {r && <p className="mb-2">{r.summary}</p>}
        <ol className="space-y-3">
          {qs.map((q, i) => {
            const a = it.answers.find((x) => x.questionId === q.id);
            const sc = r?.answers.find((x) => x.questionId === q.id);
            return (
              <li key={q.id}>
                <p className="font-medium">{i + 1}. {q.text}</p>
                {a?.clipId && <div className="mt-1 grid aspect-video max-w-sm place-items-center rounded-lg bg-zinc-800 text-xs text-zinc-300">Spoken answer: the clip plays here in the app</div>}
                <p className="mt-1 rounded bg-zinc-50 p-2">{a?.clipId && <span className="mr-1 text-xs font-medium text-zinc-500">Transcript:</span>}{a?.answer ?? "No answer"}</p>
                {sc && <p className="mt-1 text-xs text-zinc-500">Safety {sc.safety}/4 · person-centred {sc.personCentred}/4 · procedure {sc.procedure}/4 · {sc.comment}</p>}
                <p className="text-xs text-zinc-400">Look for: {q.lookFor.join("; ")}</p>
              </li>
            );
          })}
        </ol>
      </Card>
      {canAct ? (
        <Card className="space-y-3 text-sm">
          <Title>Your decision</Title>
          <div className="flex flex-wrap gap-3">
            {(Object.keys(BAND_LABELS) as ReviewBand[]).map((b) => (
              <label key={b} className="flex items-center gap-2"><input type="radio" checked={band === b} onChange={() => setBand(b)} className="accent-brand-600" />{BAND_LABELS[b]}</label>
            ))}
          </div>
          <label className="block">Note (kept on file, not shown to facilities)<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className={field} placeholder="e.g. Called them; they would wait for a second staff member and report the fall. Safe to work." /></label>
          <Btn onClick={save}>Save decision</Btn>
        </Card>
      ) : <p className="text-sm text-zinc-500">Press Start reviewing to record a decision.</p>}
    </>
  );
}

function VideoReview({ db, update, task, canAct, finish }: ReviewProps) {
  const v = db.videos.find((x) => x.id === task.subjectId);
  const [note, setNote] = useState("");
  if (!v) return <Card><p className="text-sm">The worker has deleted this video.</p></Card>;
  const decide = (redo: boolean) => update((d) => {
    if (redo) {
      d.videos = d.videos.filter((x) => x.id !== v.id);
      d.workers.find((x) => x.id === task.workerId)!.videoIntroDone = false;
      notify(d, task.workerId, "Please record your video intro again", note || "We couldn't follow the recording. Try somewhere quieter.");
    } else Object.assign(d.videos.find((x) => x.id === v.id)!, { status: "SCORED" });
    closeTask(d, task.id, redo ? "redo" : "approved", note || null);
  });
  return (
    <>
      <Card className="text-sm">
        <Title>Transcript</Title>
        <p className="text-xs text-zinc-500">&ldquo;{v.promptText}&rdquo;</p>
        <p className="mt-2 whitespace-pre-wrap">{v.transcript}</p>
        <p className="mt-2 text-xs text-zinc-500">Judge what they say and whether it&apos;s understandable. Not accent, looks or manner.</p>
      </Card>
      {canAct && (
        <Card className="space-y-3 text-sm">
          <label className="block">Note<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className={field} /></label>
          <div className="flex gap-2">
            <Btn onClick={() => { decide(false); finish("Video intro"); }}>Approve for facilities</Btn>
            <Btn variant="secondary" onClick={() => { decide(true); finish("Video intro"); }}>Ask them to record again</Btn>
          </div>
        </Card>
      )}
    </>
  );
}

// ---------- RTO: import ----------
const KIND = { create: ["green", "New student"], update: ["blue", "Update"], unchanged: ["grey", "No change"] } as const;

export function RtoImport({ db, update }: { db: Db; update: Update }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<{ plan: PlannedChange[]; errors: { line: number; message: string }[]; shape: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const run = (src: string) => {
    const parsed = parseStudentRecords(src);
    if (!parsed.students.length) { setError(parsed.errors[0]?.message ?? "No students found."); return; }
    setError(null);
    setPreview({ plan: planImport(parsed.students, db.workers, new Date()), errors: parsed.errors, shape: parsed.shape });
  };
  const apply = () => {
    if (!preview) return;
    // Plan again from the text at apply time, as the app does on the server.
    const parsed = parseStudentRecords(text);
    let created = 0, updated = 0;
    update((d) => {
      const plan = planImport(parsed.students, d.workers, new Date());
      for (const p of plan) {
        if (p.kind === "unchanged") continue;
        const creds = p.renewals.map((r) => ({ id: uid(), type: r.type, status: "VERIFIED" as const, number: null, issuedAt: r.completedOn, expiresAt: r.expiresAt, verifiedBy: "RTO record", addedBy: "rto import" }));
        if (p.kind === "create") {
          const code = (p.data.course ?? "").split(/\s+/)[0].toUpperCase();
          d.workers.push({
            id: uid(), name: p.name, studentId: p.studentId, cohortId: d.cohorts.find((c) => code && c.course.toUpperCase().startsWith(code))?.id ?? null,
            stage: "ENROLLED", suburb: p.data.suburb ?? "", lat: -33.815, lng: 151.0, visaType: "CITIZEN", qualifiedRoles: [], unitsCompleted: p.newUnits,
            placementHours: p.placementHours?.to ?? 0, languages: [], interviewDone: false, videoIntroDone: false, graduatedAt: null, credentials: creds, badges: [], culturalKnowledge: [],
          });
          created++;
        } else {
          const w = d.workers.find((x) => x.id === p.workerId)!;
          w.unitsCompleted = [...new Set([...w.unitsCompleted, ...p.newUnits])];
          w.placementHours = Math.max(w.placementHours, p.placementHours?.to ?? 0);
          w.credentials.push(...creds);
          updated++;
        }
      }
    });
    setDone(`${created} new ${created === 1 ? "student" : "students"} and ${updated} updated. Check the Pipeline tab to see them.`);
    setPreview(null);
    setText("");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Title>Import student records</Title>
        {done && <Banner tone="green">Import finished: {done}</Banner>}
        {error && <Banner tone="red">{error}</Banner>}
        {!preview ? (
          <Card className="space-y-3 text-sm">
            <label className="block font-medium">Paste a CSV export from your student management system
              <textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} className={`${field} font-mono text-xs`} placeholder="Student ID,First name,Last name,Unit code,Outcome,Completion date" />
            </label>
            <div className="flex flex-wrap gap-2">
              <Btn disabled={!text.trim()} onClick={() => run(text)}>Preview changes</Btn>
              <Btn variant="secondary" onClick={() => { setText(SAMPLE_RESULTS_CSV); setDone(null); }}>Try the sample file</Btn>
            </div>
            <p className="text-xs text-zinc-500">The app also takes a file upload.</p>
          </Card>
        ) : (
          <>
            <Card>
              <p className="text-sm text-zinc-600">Read a {preview.shape === "results" ? "results list (one row per unit)" : "student list"} with {preview.plan.length} students. <b>{preview.plan.filter((p) => p.kind !== "unchanged").length}</b> will change. Nothing has been saved yet.</p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-zinc-500"><tr><th className="py-1 pr-3">Student</th><th className="pr-3">Change</th><th className="pr-3">New units</th><th className="pr-3">Placement</th><th>First aid and CPR</th></tr></thead>
                  <tbody>{preview.plan.map((r) => (
                    <tr key={r.studentId} className="border-t border-zinc-100 align-top">
                      <td className="py-2 pr-3"><div className="font-medium">{r.name}</div><div className="text-xs text-zinc-500">{r.studentId}</div></td>
                      <td className="pr-3 pt-2"><Pill tone={KIND[r.kind][0]}>{KIND[r.kind][1]}</Pill></td>
                      <td className="pr-3 pt-2 text-xs">{r.newUnits.join(", ") || "None"}</td>
                      <td className="pr-3 pt-2 text-xs">{r.placementHours ? `${r.placementHours.from} → ${r.placementHours.to} hours` : "No change"}</td>
                      <td className="pt-2 text-xs">{r.renewals.map((x) => `${x.type === "CPR" ? "CPR" : "First aid"} valid to ${fmtDay(x.expiresAt)}`).join("; ") || "No change"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
            {preview.errors.length > 0 && (
              <Card className="border-amber-200 bg-amber-50 text-sm">
                <p className="font-semibold">Rows that will be ignored</p>
                <ul className="mt-1 list-disc pl-5">{preview.errors.map((e, i) => <li key={i}>Line {e.line}: {e.message}</li>)}</ul>
              </Card>
            )}
            <div className="flex gap-2">
              <Btn disabled={preview.plan.every((p) => p.kind === "unchanged")} onClick={apply}>Apply changes</Btn>
              <Btn variant="ghost" onClick={() => setPreview(null)}>Start again</Btn>
            </div>
          </>
        )}
      </div>
      <Card className="h-fit text-sm text-zinc-600">
        <p className="font-semibold text-zinc-900">What the import does</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Adds completed units (outcome 20, 51 or 60). Not-yet-competent and continuing results are skipped.</li>
          <li>Raises signed-off placement hours. It never lowers them.</li>
          <li>Records first aid (HLTAID011) and CPR (HLTAID009) you issued, so expiry alerts stop.</li>
          <li>Creates students who aren&apos;t in CareMatch yet. It never deletes anyone.</li>
        </ul>
        <p className="mt-3">Reads VETtrak&apos;s results export. A direct VETtrak connection can replace this upload later.</p>
      </Card>
    </div>
  );
}

// ---------- RTO: outcomes ----------
const PERIODS = { "30": "Last 30 days", "90": "Last 90 days", "365": "Last 12 months" } as const;
const STAGE: Record<string, string> = { ENROLLED: "Enrolled", PLACEMENT: "On placement", JOB_READY: "Job ready", ACTIVE: "Active", EMPLOYED: "Employed" };

export function RtoOutcomes({ db }: { db: Db }) {
  const [period, setPeriod] = useState<keyof typeof PERIODS>("90");
  const [showCsv, setShowCsv] = useState(false);
  const o = useMemo(() => {
    const now = new Date();
    const from = new Date(now.getTime() - Number(period) * 86_400_000);
    return computeOutcomes({
      workers: db.workers.map((w) => {
        const mw = toMatchWorker(db, w, null, now);
        const items = readiness({ ...mw, interviewDone: w.interviewDone, videoIntroDone: w.videoIntroDone, placementHours: w.placementHours }, now);
        const c = db.cohorts.find((x) => x.id === w.cohortId);
        return { id: w.id, studentId: w.studentId, name: w.name, cohort: c ? `${c.course.split(" ")[0]} ${c.intake}` : null, stage: w.stage, graduatedAt: w.graduatedAt, readyDone: items.filter((i) => i.done).length, readyTotal: items.length };
      }),
      shifts: db.shifts.map((s) => ({ ...s, createdAt: s.createdAt ?? s.startsAt })),
      bookings: db.bookings.map((b) => ({ ...b, respondedAt: b.respondedAt ?? null })),
      credentials: db.workers.flatMap((w) => w.credentials.map((c) => ({ workerId: w.id, type: c.type, status: c.status, expiresAt: c.expiresAt, verifiedBy: c.verifiedBy, issuedAt: c.issuedAt ?? null }))),
      references: db.references,
    }, from, now, now);
  }, [db, period]);
  const pct = (v: number | null) => (v === null ? "Not enough data" : `${v}%`);
  const target = (v: number | null, t: number) => <Pill tone={v === null ? "grey" : v >= t ? "green" : "amber"}>Pilot target {t}%</Pill>;
  const stat = (label: string, value: string, detail?: string, extra?: React.ReactNode) => (
    <Card><p className="text-xs font-medium text-zinc-500">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p>{detail && <p className="mt-1 text-xs text-zinc-500">{detail}</p>}{extra && <div className="mt-2">{extra}</div>}</Card>
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Title>Pilot outcomes</Title>
        <div className="flex flex-wrap gap-2 text-sm">
          {(Object.keys(PERIODS) as (keyof typeof PERIODS)[]).map((k) => (
            <button key={k} onClick={() => setPeriod(k)} className={`rounded-full px-3 py-1 ${k === period ? "bg-brand-600 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"}`}>{PERIODS[k]}</button>
          ))}
          <Btn variant="secondary" className="py-1" onClick={() => setShowCsv((x) => !x)}>{showCsv ? "Hide CSV" : "Show CSV"}</Btn>
        </div>
      </div>
      {showCsv && (
        <Card className="text-sm">
          <p className="text-xs text-zinc-500">The app downloads this as a file for RTO staff. Here it&apos;s shown so you can copy it.</p>
          <textarea readOnly rows={8} value={outcomesCsv(o)} className={`${field} font-mono text-xs`} />
        </Card>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stat("Shifts filled", pct(o.fillRate), `${o.filled} of ${o.posted} shifts that started in the period`, target(o.fillRate, 70))}
        {stat("Graduates working within 30 days", pct(o.graduateRate30), o.graduates ? `${o.graduatesWithShift30} of ${o.graduates} graduates` : "Counts graduates from at least 30 days ago", target(o.graduateRate30, 50))}
        {stat("Median time to fill", o.medianHoursToFill === null ? "Not enough data" : `${Math.round(o.medianHoursToFill)} hours`, "From posting to a worker accepting")}
        {stat("Median days to first shift", o.medianDaysToFirstShift === null ? "Not enough data" : `${o.medianDaysToFirstShift} days`, "After graduating")}
        {stat("Active workers", String(o.activeWorkers), o.shiftsPerActiveWorker === null ? undefined : `${o.shiftsPerActiveWorker} shifts each on average`)}
        {stat("Facilities rebooking the same worker", pct(o.repeatRate), "Shifts where the facility had booked that worker before")}
        {stat("First aid and CPR renewed with you", String(o.renewedByRto), `${o.lapsedNow} credentials have lapsed right now`)}
        {stat("Supervisors who would rehire", pct(o.rehireRate), `${o.referencesReceived} placement references received`)}
      </div>
      {o.byCohort.length > 0 && (
        <Card>
          <p className="font-semibold">By cohort</p>
          <table className="mt-2 w-full text-left text-sm">
            <thead className="text-xs text-zinc-500"><tr><th className="py-1">Cohort</th><th>Graduates</th><th>Working within 30 days</th></tr></thead>
            <tbody>{o.byCohort.map((c) => <tr key={c.cohort} className="border-t border-zinc-100"><td className="py-2">{c.cohort}</td><td>{c.graduates}</td><td>{c.withShift30} ({Math.round((c.withShift30 / c.graduates) * 100)}%)</td></tr>)}</tbody>
          </table>
        </Card>
      )}
      <Card className="p-0">
        <div className="border-b border-black/5 px-4 py-3 font-semibold">Students</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-zinc-500"><tr><th className="px-4 py-2">Student</th><th className="pr-3">Cohort</th><th className="pr-3">Stage</th><th className="pr-3">Graduated</th><th className="pr-3">First shift</th><th className="pr-3">Shifts</th><th className="pr-4">Ready to work</th></tr></thead>
            <tbody>{o.students.map((s) => (
              <tr key={s.studentId + s.name} className="border-t border-zinc-100">
                <td className="px-4 py-2"><div className="font-medium">{s.name}</div><div className="text-xs text-zinc-500">{s.studentId}</div></td>
                <td className="pr-3 text-xs">{s.cohort}</td><td className="pr-3">{STAGE[s.stage] ?? s.stage}</td>
                <td className="pr-3 text-xs">{s.graduatedAt ? fmtDay(s.graduatedAt) : ""}</td>
                <td className="pr-3 text-xs">{s.firstShiftAt ? `${fmtDay(s.firstShiftAt)}${s.daysToFirstShift !== null ? ` (${s.daysToFirstShift} days)` : ""}` : ""}</td>
                <td className="pr-3">{s.shiftsCompleted}</td><td className="pr-4">{s.readiness}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export const queueSize = (db: Db) => db.reviewTasks.filter((t) => t.status === "OPEN").length;

// ---------- RTO: check records from the in-house system ----------
const CHECK_ACTION = {
  "add-verified": ["green", "Add as verified"], "add-pending": ["blue", "Add, ops confirms"], "add-unit": ["green", "Add unit HLTWHS005"],
  "have-it": ["grey", "Already have it"], expired: ["amber", "Expired, skipped"], "no-student": ["red", "Student not found"],
} as const;

export function RtoChecksImport({ db, update }: { db: Db; update: Update }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<{ plan: PlannedCheck[]; errors: { line: number; message: string }[]; untracked: { name: string; rows: number }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const run = () => {
    const parsed = parseCheckRecords(text);
    if (!parsed.records.length && !parsed.untracked.length) { setError(parsed.errors[0]?.message ?? "No checks found."); return; }
    setError(null);
    setPreview({ plan: planCheckImport(parsed.records, db.workers, new Date()), errors: parsed.errors, untracked: parsed.untracked });
  };
  const apply = () => {
    const c = { verified: 0, toOps: 0, units: 0 };
    update((d) => {
      for (const p of planCheckImport(parseCheckRecords(text).records, d.workers, new Date())) {
        const w = d.workers.find((x) => x.id === p.workerId);
        if (!w) continue;
        if (p.action === "add-unit") { if (!w.unitsCompleted.includes("HLTWHS005")) w.unitsCompleted.push("HLTWHS005"); c.units++; continue; }
        if (p.action !== "add-verified" && p.action !== "add-pending") continue;
        const type = p.record.type as CredentialType;
        const verified = p.action === "add-verified";
        const id = uid();
        w.credentials.push({ id, type, status: verified ? "VERIFIED" : "PENDING", number: p.record.number, issuedAt: p.record.issuedAt, expiresAt: p.record.expiresAt, verifiedBy: verified ? "RTO record" : null, addedBy: "rto import", createdAt: new Date() });
        if (verified) c.verified++;
        else { openTask(d, "CREDENTIAL", id, w.id, `${CREDENTIAL_LABELS[type]} from RTO records to confirm`); c.toOps++; }
      }
    });
    setDone(`${c.verified} added as verified RTO records, ${c.toOps} sent to the review queue${c.units ? `, ${c.units} manual handling unit added` : ""}. Open the review queue from the home screen to confirm them.`);
    setPreview(null); setText("");
  };
  const changes = preview?.plan.filter((p) => p.action.startsWith("add")).length ?? 0;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        {done && <Banner tone="green">Checks imported: {done}</Banner>}
        {error && <Banner tone="red">{error}</Banner>}
        {!preview ? (
          <Card className="space-y-3 text-sm">
            <label className="block font-medium">Paste a CSV export from your in-house records system
              <textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} className={`${field} font-mono text-xs`} placeholder="Student ID,Student,Check,Reference,Issued,Expiry" />
            </label>
            <div className="flex flex-wrap gap-2">
              <Btn disabled={!text.trim()} onClick={run}>Preview checks</Btn>
              <Btn variant="secondary" onClick={() => { setText(SAMPLE_CHECKS_CSV); setDone(null); }}>Try the sample file</Btn>
            </div>
          </Card>
        ) : (
          <>
            <Card>
              <p className="text-sm text-zinc-600">Read {preview.plan.length} checks. <b>{changes}</b> will be added. Nothing has been saved yet.</p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-zinc-500"><tr><th className="py-1 pr-3">Student</th><th className="pr-3">Check</th><th className="pr-3">Reference</th><th className="pr-3">Expiry</th><th>What happens</th></tr></thead>
                  <tbody>{preview.plan.map((p) => (
                    <tr key={p.record.line} className="border-t border-zinc-100 align-top">
                      <td className="py-2 pr-3"><div className="font-medium">{p.workerName ?? p.record.name}</div><div className="text-xs text-zinc-500">{p.record.studentId}</div></td>
                      <td className="pr-3 pt-2">{p.record.rawType}</td>
                      <td className="pr-3 pt-2 font-mono text-xs">{p.record.number ?? ""}</td>
                      <td className="pr-3 pt-2 text-xs">{p.record.expiresAt ? fmtDay(p.record.expiresAt) : "None"}</td>
                      <td className="pt-2"><Pill tone={CHECK_ACTION[p.action][0]}>{CHECK_ACTION[p.action][1]}</Pill></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </Card>
            {(preview.errors.length > 0 || preview.untracked.length > 0) && (
              <Card className="border-amber-200 bg-amber-50 text-sm">
                <p className="font-semibold">Not imported</p>
                <ul className="mt-1 list-disc pl-5">
                  {preview.untracked.map((u) => <li key={u.name}>{u.name}: {u.rows} {u.rows === 1 ? "row" : "rows"}. CareMatch doesn&apos;t track this yet.</li>)}
                  {preview.errors.map((e, i) => <li key={i}>Line {e.line}: {e.message}</li>)}
                </ul>
              </Card>
            )}
            <div className="flex gap-2">
              <Btn disabled={changes === 0} onClick={apply}>Add {changes} {changes === 1 ? "check" : "checks"}</Btn>
              <Btn variant="ghost" onClick={() => setPreview(null)}>Start again</Btn>
            </div>
          </>
        )}
      </div>
      <Card className="h-fit text-sm text-zinc-600">
        <p className="font-semibold text-zinc-900">How checks are imported</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>First aid, CPR and vaccinations you recorded go straight into the wallet as verified RTO records.</li>
          <li>NDIS screening, police checks, WWCC, AHPRA and visas go to the review queue. Ops confirms each one on the official register, because a clearance can change after you recorded it.</li>
          <li>Manual handling is added as unit HLTWHS005.</li>
          <li>Expired checks, checks already in CareMatch and students not yet imported are skipped. Nothing is ever removed.</li>
        </ul>
      </Card>
    </div>
  );
}

export function RtoImportTabs({ db, update }: { db: Db; update: Update }) {
  const [src, setSrc] = useState<"students" | "checks">("students");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm">
        {([["students", "Units and placement (VETtrak)"], ["checks", "Checks (in-house system)"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setSrc(k)} className={`rounded-full px-3 py-1 ${src === k ? "bg-brand-600 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"}`}>{l}</button>
        ))}
      </div>
      {src === "students" ? <RtoImport db={db} update={update} /> : <RtoChecksImport db={db} update={update} />}
    </div>
  );
}
