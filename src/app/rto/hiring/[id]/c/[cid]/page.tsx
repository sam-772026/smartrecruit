import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { fmtDay } from "@/lib/time";
import { RtoShell } from "@/components/RtoShell";
import { Button, Card, Pill, Progress, SectionTitle } from "@/components/ui";
import { ROLE_BAND_LABELS, ROLE_BAND_TONES, WEIGHT_LABELS, withTemplateGuide, type RoleBand } from "@/lib/hiring/rubric";
import { GUIDE_SCORER } from "@/lib/hiring/scorer";
import { candidateAnswers, candidateResult, roleDef } from "@/lib/hiring/store";
import { decideAction, deleteCandidateAction, rescoreAction } from "../../../actions";
import { Flash, field } from "../../../../_parts";

export const dynamic = "force-dynamic";

export default async function CandidatePage({ params, searchParams }: { params: Promise<{ id: string; cid: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("rto");
  const { id, cid } = await params;
  const sp = await searchParams;
  const c = await db.roleCandidate.findUnique({ where: { id: cid }, include: { role: true, clips: { where: { deletedAt: null } } } });
  if (!c || c.roleId !== id) notFound();
  await audit(`rto:${s.id}`, "hiring.candidate.viewed", `candidate:${c.id}`);
  const def = roleDef(c.role);
  const answers = candidateAnswers(c);
  const r = candidateResult(c);
  const band = c.band as RoleBand | null;
  const submitted = c.status === "SCORED" || c.status === "NEEDS_HUMAN" || c.status === "SUBMITTED";

  return (
    <RtoShell>
      <Link href={`/rto/hiring/${c.roleId}`} className="text-sm text-accent-ink">← {c.role.title}</Link>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">{c.name}</h1>
          <p className="text-sm text-muted">
            {c.email}
            {c.submittedAt && ` · submitted ${fmtDay(c.submittedAt)}`}
            {c.deleteAfter && ` · answers deleted ${fmtDay(c.deleteAfter)}`}
          </p>
        </div>
        {c.score !== null && band && (
          <div className="text-right">
            <p className="text-3xl font-semibold tabular-nums">{c.score}</p>
            <Pill tone={ROLE_BAND_TONES[band]}>{ROLE_BAND_LABELS[band]}</Pill>
          </div>
        )}
      </div>
      <div className="mb-4 space-y-2">
        {sp.saved && <Flash tone="green">Saved.</Flash>}
        {sp.error && <Flash tone="red">{sp.error}</Flash>}
        {c.status === "NEEDS_HUMAN" && <Flash tone="red">The AI couldn&apos;t score this interview. Read the answers below, or try scoring again.</Flash>}
        {!submitted && <Flash tone="red">This candidate hasn&apos;t submitted yet ({answers.length} of {def.questions.length} answered).</Flash>}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {r && (
            <Card>
              <SectionTitle>Summary</SectionTitle>
              <p className="text-sm">{r.summary}</p>
              {r.redFlag && <p className="mt-3 rounded-control bg-warn-soft px-3 py-2 text-sm text-warn"><span className="font-semibold">Check this: </span>{r.redFlag}</p>}
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-[13px] font-medium text-muted">Strengths</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-sm">{r.strengths.length ? r.strengths.map((x) => <li key={x}>{x}</li>) : <li className="text-muted">None noted</li>}</ul>
                </div>
                <div>
                  <p className="text-[13px] font-medium text-muted">Gaps</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-sm">{r.concerns.length ? r.concerns.map((x) => <li key={x}>{x}</li>) : <li className="text-muted">None noted</li>}</ul>
                </div>
              </div>
            </Card>
          )}

          {r && (
            <Card>
              <SectionTitle>Rubric</SectionTitle>
              <ul className="space-y-3">
                {def.criteria.map((cr) => {
                  const x = r.criteria.find((y) => y.criterionId === cr.id);
                  return (
                    <li key={cr.id} className="text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{cr.name} <span className="text-xs font-normal text-muted">({WEIGHT_LABELS[cr.weight].toLowerCase()})</span></span>
                        <span className="tabular-nums text-muted">{x?.score ?? "–"} / 4</span>
                      </div>
                      <div className="mt-1"><Progress value={x?.score ?? 0} max={4} tone={(x?.score ?? 0) <= 1 ? "red" : (x?.score ?? 0) === 2 ? "amber" : "brand"} /></div>
                      {x && <p className="mt-1 text-xs text-muted">{x.evidence}</p>}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          <Card>
            <SectionTitle>Answers</SectionTitle>
            <ol className="space-y-5">
              {def.questions.map((q, i) => {
                const a = answers.find((x) => x.questionId === q.id);
                const qs = r?.answers.find((x) => x.questionId === q.id);
                const clip = a?.clipId ? c.clips.find((k) => k.id === a.clipId && k.filePath) : null;
                return (
                  <li key={q.id} className="text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-medium">{i + 1}. {q.text}</p>
                      {qs && <Pill tone={qs.score >= 3 ? "green" : qs.score === 2 ? "amber" : "red"}>{qs.score}/4</Pill>}
                    </div>
                    {a ? (
                      <>
                        <p className="mt-2 whitespace-pre-wrap rounded-control bg-surface p-3">{a.answer}</p>
                        {a.clipId && <p className="mt-1 text-xs text-muted">Spoken answer; the text above is the transcript the candidate checked.</p>}
                        {clip && <video src={`/api/hiring/clip/${clip.id}`} controls preload="none" className="mt-2 w-full max-w-sm rounded-control bg-black" />}
                      </>
                    ) : (
                      <p className="mt-2 text-muted">Not answered yet.</p>
                    )}
                    {qs && <p className="mt-1 text-xs text-muted">{qs.comment}</p>}
                    <details className="mt-1 text-xs text-muted">
                      <summary className="cursor-pointer">Answer guide</summary>
                      <ul className="mt-1 list-disc pl-4">{q.lookFor.map((l) => <li key={l}>{l}</li>)}</ul>
                      {withTemplateGuide(q, def.criteria).modelAnswer?.trim() && (
                        <>
                          <p className="mt-2 font-medium">Model answer</p>
                          <p className="mt-1 whitespace-pre-wrap">{withTemplateGuide(q, def.criteria).modelAnswer}</p>
                        </>
                      )}
                    </details>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          {r && r.followUpQuestions.length > 0 && (
            <Card>
              <SectionTitle>Ask at the face-to-face</SectionTitle>
              <ul className="list-disc space-y-1 pl-4 text-sm">{r.followUpQuestions.map((x) => <li key={x}>{x}</li>)}</ul>
            </Card>
          )}
          {submitted && (
            <Card>
              <SectionTitle>Your decision</SectionTitle>
              <form action={decideAction} className="space-y-3 text-sm">
                <input type="hidden" name="candidateId" value={c.id} />
                {[
                  ["NEXT_ROUND", "Invite to face-to-face interview"],
                  ["NOT_PROGRESSING", "Not progressing"],
                  ["", "Undecided"],
                ].map(([v, l]) => (
                  <label key={v} className="flex items-center gap-2">
                    <input type="radio" name="decision" value={v} defaultChecked={(c.decision ?? "") === v} /> {l}
                  </label>
                ))}
                <textarea name="staffNote" defaultValue={c.staffNote ?? ""} rows={3} placeholder="Private note (optional)" className={field} />
                <Button className="w-full">Save decision</Button>
              </form>
              <p className="mt-2 text-xs text-muted">Candidates aren&apos;t told automatically. Contact them yourself.</p>
            </Card>
          )}
          {(c.status === "NEEDS_HUMAN" || c.status === "SUBMITTED" || c.status === "SCORED") && (
            <Card className="text-sm">
              <form action={rescoreAction}>
                <input type="hidden" name="candidateId" value={c.id} />
                <Button variant="secondary" className="w-full">{c.status === "SCORED" ? "Score again" : "Try scoring again"}</Button>
              </form>
              {c.provider && (
                <p className="mt-2 text-xs text-muted">
                  {c.provider === GUIDE_SCORER
                    ? "Scored against your answer guide (key points and model answers), not AI. AI scoring takes over once it is switched on; score again then."
                    : c.provider === "stand-in"
                      ? "Scored by the old stand-in scorer. Score again to use your answer guide."
                      : `Scored by AI (${c.provider}).`}
                </p>
              )}
            </Card>
          )}
          <Card className="text-sm">
            <SectionTitle>Delete</SectionTitle>
            <form action={deleteCandidateAction} className="space-y-2">
              <input type="hidden" name="candidateId" value={c.id} />
              <label className="flex items-start gap-2 text-xs text-muted">
                <input type="checkbox" name="confirm" className="mt-0.5" /> Delete this candidate&apos;s answers, recordings and scores now. This can&apos;t be undone.
              </label>
              <Button variant="danger" className="w-full">Delete candidate</Button>
            </form>
          </Card>
        </div>
      </div>
    </RtoShell>
  );
}
