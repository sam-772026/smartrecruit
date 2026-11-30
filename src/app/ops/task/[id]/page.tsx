import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS } from "@/lib/compliance";
import { CHECK_RULES } from "@/lib/integrations/checks";
import { KIND_LABELS, type TaskKind } from "@/lib/ops";
import { BAND_LABELS, QUESTIONS, type InterviewResult, type InterviewRole } from "@/lib/ai/rubric";
import { fmtDay } from "@/lib/time";
import { OpsShell } from "@/components/OpsShell";
import { Button, Card, Pill, SectionTitle } from "@/components/ui";
import { claimTask, decideCredential, decideInterview, decideVideo, releaseTask } from "../../actions";

export const dynamic = "force-dynamic";
const field = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";

export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("ops");
  const { id } = await params;
  const sp = await searchParams;
  const t = await db.reviewTask.findUnique({ where: { id }, include: { worker: { include: { credentials: true } } } });
  if (!t) notFound();
  const mine = t.claimedBy === s.id;
  const open = t.status === "OPEN";

  return (
    <OpsShell who={s.id}>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4">
          <Card>
            <p className="text-xs font-semibold uppercase text-zinc-500">{KIND_LABELS[t.kind as TaskKind]}</p>
            <h1 className="text-lg font-semibold">{t.worker.name}</h1>
            <p className="text-sm text-zinc-600">{t.worker.studentId} · {t.worker.suburb} · {t.worker.visaType.replace("_", " ").toLowerCase()}</p>
            <p className="mt-2 text-sm">{t.reason}</p>
            <p className="mt-1 text-xs text-zinc-500">Opened {fmtDay(t.createdAt)} · due {fmtDay(t.dueAt)}</p>
            {open && !t.claimedBy && (
              <form action={claimTask} className="mt-3"><input type="hidden" name="taskId" value={t.id} /><Button>Start reviewing</Button></form>
            )}
            {open && mine && (
              <form action={releaseTask} className="mt-3"><input type="hidden" name="taskId" value={t.id} /><Button variant="secondary">Put back in the queue</Button></form>
            )}
            {open && t.claimedBy && !mine && <p className="mt-3 text-sm text-amber-800">{t.claimedBy} is working on this.</p>}
            {!open && <p className="mt-3"><Pill tone="green">Closed: {t.outcome}</Pill> <span className="text-xs text-zinc-500">{t.closedBy}</span></p>}
          </Card>
          <Card>
            <SectionTitle>Wallet</SectionTitle>
            <ul className="space-y-1 text-xs">
              {t.worker.credentials.map((c) => (
                <li key={c.id} className="flex justify-between gap-2">
                  <span>{CREDENTIAL_LABELS[c.type]}</span>
                  <Pill tone={c.status === "VERIFIED" ? "green" : c.status === "PENDING" ? "blue" : "red"}>{c.status.toLowerCase()}{c.expiresAt ? ` · ${fmtDay(c.expiresAt)}` : ""}</Pill>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="space-y-4 lg:col-span-2">
          {sp.error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">{sp.error}</div>}
          {t.kind === "CREDENTIAL" && <CredentialReview taskId={t.id} subjectId={t.subjectId} canAct={open && mine} />}
          {t.kind === "INTERVIEW" && <InterviewReview taskId={t.id} subjectId={t.subjectId} canAct={open && mine} />}
          {t.kind === "VIDEO" && <VideoReview taskId={t.id} subjectId={t.subjectId} canAct={open && mine} />}
        </div>
      </div>
    </OpsShell>
  );
}

async function CredentialReview({ taskId, subjectId, canAct }: { taskId: string; subjectId: string; canAct: boolean }) {
  const c = await db.credential.findUnique({ where: { id: subjectId } });
  if (!c) return <Card><p className="text-sm">This credential has been replaced or removed.</p></Card>;
  const rule = CHECK_RULES[c.type];
  return (
    <>
      <Card>
        <SectionTitle>{CREDENTIAL_LABELS[c.type]}</SectionTitle>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-zinc-500">Number given</dt><dd className="font-mono">{c.number ?? "none"}</dd>
          <dt className="text-zinc-500">Expiry given</dt><dd>{c.expiresAt ? fmtDay(c.expiresAt) : "none"}</dd>
          <dt className="text-zinc-500">Added by</dt><dd>{c.addedBy ?? "unknown"} on {fmtDay(c.createdAt)}</dd>
        </dl>
        <h3 className="mt-4 text-sm font-semibold">How to check it</h3>
        {rule.register && (
          <p className="text-sm">
            <a href={rule.register.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">{rule.register.name} ↗</a>
          </p>
        )}
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm">{rule.steps.map((x) => <li key={x}>{x}</li>)}</ol>
        <p className="mt-2 text-xs text-zinc-500">Automation: {rule.apiPath}</p>
      </Card>
      {canAct ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <SectionTitle>Confirm it</SectionTitle>
            <form action={decideCredential} className="space-y-3 text-sm">
              <input type="hidden" name="taskId" value={taskId} />
              <input type="hidden" name="action" value="verify" />
              <label className="block">Number as shown on the register<input name="number" defaultValue={c.number ?? ""} className={field} /></label>
              {rule.needsExpiry && <label className="block">Expiry as shown<input type="date" name="expiresAt" defaultValue={c.expiresAt?.toISOString().slice(0, 10)} className={field} /></label>}
              {c.type === "VISA_WORK_RIGHTS" && <label className="block">Work conditions<input name="conditions" placeholder="e.g. 8105" className={field} /></label>}
              <label className="flex items-start gap-2"><input type="checkbox" name="checked" className="mt-0.5 size-4 accent-brand-600" /><span>I checked this against the official source just now.</span></label>
              <Button className="w-full">Mark verified</Button>
            </form>
          </Card>
          <Card>
            <SectionTitle>Can&apos;t confirm</SectionTitle>
            <form action={decideCredential} className="space-y-3 text-sm">
              <input type="hidden" name="taskId" value={taskId} />
              <label className="block">Message to the worker<textarea name="reason" rows={4} className={field} placeholder="e.g. The number doesn't match the register. Please check your clearance letter and send it again." /></label>
              <div className="flex gap-2">
                <Button name="action" value="more-info" variant="secondary" className="flex-1">Ask for more</Button>
                <Button name="action" value="reject" variant="secondary" className="flex-1 text-rose-700">Reject</Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}
    </>
  );
}

async function InterviewReview({ taskId, subjectId, canAct }: { taskId: string; subjectId: string; canAct: boolean }) {
  const it = await db.interview.findUnique({ where: { id: subjectId } });
  if (!it) return <Card><p className="text-sm">Interview not found.</p></Card>;
  const r = it.result as InterviewResult | null;
  const qs = QUESTIONS[it.role as InterviewRole];
  const answers = it.answers as { questionId: string; answer: string; clipId?: string }[];
  const clipIds = answers.map((a) => a.clipId).filter((x): x is string => !!x);
  const clips = new Map((await db.answerClip.findMany({ where: { id: { in: clipIds } } })).map((c) => [c.id, c]));
  return (
    <>
      <Card>
        <div className="flex items-center justify-between">
          <SectionTitle>AI assessment</SectionTitle>
          {it.band && <Pill tone={it.band === "NEEDS_CONVERSATION" ? "amber" : "green"}>{BAND_LABELS[it.band as keyof typeof BAND_LABELS]} · score {it.score}</Pill>}
        </div>
        {r ? <p className="text-sm">{r.summary}</p> : <p className="text-sm text-amber-800">The AI couldn&apos;t score this one. Read the answers and decide.</p>}
        {r?.unsafeAnswer && <p className="mt-2 text-sm font-semibold text-rose-700">At least one answer describes something unsafe.</p>}
      </Card>
      <Card>
        <SectionTitle>Answers</SectionTitle>
        {clipIds.length > 0 && <p className="mb-2 text-xs text-zinc-500">Some answers were spoken. Judge what they say, as in the transcript, not accent, looks or manner.</p>}
        <ol className="space-y-3 text-sm">
          {qs.map((q, i) => {
            const a = answers.find((x) => x.questionId === q.id);
            const sc = r?.answers.find((x) => x.questionId === q.id);
            return (
              <li key={q.id}>
                <p className="font-medium">{i + 1}. {q.text}</p>
                {a?.clipId && (clips.get(a.clipId)?.filePath ? (
                  <video src={`/api/interview/clip/${a.clipId}`} controls preload="none" playsInline className="mt-1 aspect-video w-full max-w-sm rounded-lg bg-black" />
                ) : <p className="mt-1 text-xs text-zinc-500">Spoken answer; the worker has deleted the recording.</p>)}
                <p className="mt-1 rounded bg-zinc-50 p-2">{a?.clipId && <span className="mr-1 text-xs font-medium text-zinc-500">Transcript:</span>}{a?.answer ?? "No answer"}</p>
                {sc && <p className="mt-1 text-xs text-zinc-500">Safety {sc.safety}/4 · person-centred {sc.personCentred}/4 · procedure {sc.procedure}/4 · {sc.comment}</p>}
                <p className="text-xs text-zinc-400">Look for: {q.lookFor.join("; ")}</p>
              </li>
            );
          })}
        </ol>
      </Card>
      {canAct && (
        <Card>
          <SectionTitle>Your decision</SectionTitle>
          <form action={decideInterview} className="space-y-3 text-sm">
            <input type="hidden" name="taskId" value={taskId} />
            <div className="flex flex-wrap gap-3">
              {(Object.keys(BAND_LABELS) as (keyof typeof BAND_LABELS)[]).map((b) => (
                <label key={b} className="flex items-center gap-2"><input type="radio" name="band" value={b} defaultChecked={it.band === b} className="accent-brand-600" />{BAND_LABELS[b]}</label>
              ))}
            </div>
            <label className="block">Note (kept on file, not shown to facilities)<textarea name="note" rows={3} className={field} placeholder="e.g. Called her; she would wait for a second staff member and report the fall. Safe to work." /></label>
            <Button>Save decision</Button>
          </form>
        </Card>
      )}
    </>
  );
}

async function VideoReview({ taskId, subjectId, canAct }: { taskId: string; subjectId: string; canAct: boolean }) {
  const v = await db.videoIntro.findUnique({ where: { id: subjectId } });
  if (!v || v.status === "DELETED") return <Card><p className="text-sm">The worker has deleted this video.</p></Card>;
  return (
    <>
      <Card>
        <SectionTitle>Transcript</SectionTitle>
        <p className="text-xs text-zinc-500">&ldquo;{v.promptText}&rdquo;</p>
        <p className="mt-2 whitespace-pre-wrap text-sm">{v.transcript}</p>
        {v.filePath && <video src={`/api/video/${v.id}`} controls preload="none" className="mt-3 aspect-video w-full max-w-md rounded-lg bg-black" />}
        <p className="mt-2 text-xs text-zinc-500">Judge what they say and whether it&apos;s understandable. Not accent, looks or manner.</p>
      </Card>
      {canAct && (
        <Card>
          <form action={decideVideo} className="space-y-3 text-sm">
            <input type="hidden" name="taskId" value={taskId} />
            <label className="block">Note<textarea name="note" rows={3} className={field} placeholder="e.g. Clear, on topic, talks about dementia placement." /></label>
            <div className="flex gap-2">
              <Button name="action" value="approve">Approve for facilities</Button>
              <Button name="action" value="redo" variant="secondary">Ask them to record again</Button>
            </div>
          </form>
        </Card>
      )}
    </>
  );
}
