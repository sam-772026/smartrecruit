import { requireSession } from "@/lib/session";
import { latestInterview, MIN_ANSWER_CHARS, interviewResult, type StoredAnswer } from "@/lib/screening";
import { BAND_LABELS, QUESTIONS, TAG_LABELS, type Band, type InterviewRole } from "@/lib/ai/rubric";
import { ROLE_LABELS } from "@/lib/compliance";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, ConfirmSubmit, Pill, Progress, SectionTitle, Notice } from "@/components/ui";
import { answerQuestion, beginInterview, deleteInterviewClips } from "../screening-actions";
import { db } from "@/lib/db";
import Link from "next/link";
import { AnswerRecorder } from "./AnswerRecorder";

export const dynamic = "force-dynamic";


export default async function InterviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("worker");
  const sp = await searchParams;
  const it = await latestInterview(s.id);

  if (!it) {
    return (
      <WorkerSubpage title="Screening interview">
        <Card>
          <h2 className="text-lg font-semibold">Five real situations, in your own words</h2>
          <p className="mt-2 text-sm text-muted">
            You&apos;ll read five short scenarios from aged care or disability support and say what you would do. Type each answer, or record yourself saying it if that&apos;s easier. It takes 10 to 15 minutes. There are no trick questions.
          </p>
        </Card>
        <Card>
          <SectionTitle>What we look at</SectionTitle>
          <ul className="space-y-1 text-sm">
            <li>✓ Keeping people safe and staying within your role</li>
            <li>✓ Dignity, choice and respectful care</li>
            <li>✓ Following the care plan, reporting and asking for help</li>
          </ul>
          <SectionTitle>What we don&apos;t</SectionTitle>
          <p className="text-sm text-muted">Spelling, grammar or how formal your writing is. For recorded answers, only the words you say are read: never your face, accent, expressions or manner. Answer the way you&apos;d explain it to a team leader.</p>
        </Card>
        <Card className="text-sm text-muted">
          <p>
            AI suggests scores against a set rubric. A person at the RTO checks any borderline result and a sample of the rest. You&apos;ll see your summary afterwards and can ask us to review it.
          </p>
        </Card>
        <form action={beginInterview}>
          <Button size="lg" className="w-full">Start interview</Button>
        </form>
      </WorkerSubpage>
    );
  }

  const role = it.role as InterviewRole;
  const qs = QUESTIONS[role];
  const answers = it.answers as StoredAnswer[];

  if (it.status === "IN_PROGRESS") {
    const q = qs[answers.length];
    const found = sp.clip ? await db.answerClip.findUnique({ where: { id: sp.clip } }) : null;
    const clip = found && found.workerId === s.id && found.interviewId === it.id && found.questionId === q.id && !found.deletedAt ? found : null;
    return (
      <WorkerSubpage title="Screening interview">
        <div>
          <p className="mb-1 text-xs text-muted">
            Question {answers.length + 1} of {qs.length} · {ROLE_LABELS[role]}
          </p>
          <Progress value={answers.length} max={qs.length} />
        </div>
        <Card>
          <p className="text-base font-medium leading-relaxed">{q.text}</p>
        </Card>
        {sp.short && <Notice tone="amber">Please add a bit more detail, at least a couple of sentences.</Notice>}
        {clip ? (
          <>
            {clip.filePath && <video src={`/api/interview/clip/${clip.id}`} controls playsInline className="aspect-[4/3] w-full rounded-sheet bg-black" />}
            <Card className="text-sm">
              <p className="font-medium">Check the transcript of your answer</p>
              <p className="mt-1 text-muted">This is what gets scored. Fix anything the captions got wrong so it matches what you said.</p>
            </Card>
            <form action={answerQuestion} className="space-y-3">
              <input type="hidden" name="interviewId" value={it.id} />
              <input type="hidden" name="questionId" value={q.id} />
              <input type="hidden" name="clipId" value={clip.id} />
              <label htmlFor="answer" className="sr-only">Transcript of your answer</label>
              <textarea id="answer" name="answer" rows={8} required minLength={MIN_ANSWER_CHARS} defaultValue={clip.transcript ?? ""} className="w-full rounded-card border border-line-strong bg-raised p-3 text-base" />
              <Button size="lg" className="w-full">{answers.length + 1 === qs.length ? "Finish and get my summary" : "Next question"}</Button>
            </form>
            <Link href="/worker/interview?mode=video" className="block text-center text-sm font-medium text-accent-ink">Record it again</Link>
          </>
        ) : sp.mode === "video" ? (
          <>
            {sp.gone && <Notice tone="amber">That recording is no longer available. Please record it again.</Notice>}
            <AnswerRecorder interviewId={it.id} questionId={q.id} />
            <Link href="/worker/interview" className="block text-center text-sm font-medium text-accent-ink">Type my answer instead</Link>
          </>
        ) : (
          <>
            <form action={answerQuestion} className="space-y-3">
              <input type="hidden" name="interviewId" value={it.id} />
              <input type="hidden" name="questionId" value={q.id} />
              <label htmlFor="answer" className="sr-only">
                Your answer
              </label>
              <textarea
                id="answer"
                name="answer"
                rows={8}
                required
                minLength={MIN_ANSWER_CHARS}
                placeholder="What would you do, step by step?"
                className="w-full rounded-card border border-line-strong bg-raised p-3 text-base"
              />
              <Button size="lg" className="w-full">{answers.length + 1 === qs.length ? "Finish and get my summary" : "Next question"}</Button>
            </form>
            <Link href="/worker/interview?mode=video" className="block text-center text-sm font-medium text-accent-ink">Prefer to say it? Record your answer</Link>
          </>
        )}
      </WorkerSubpage>
    );
  }

  const r = interviewResult(it);
  const recordings = await db.answerClip.count({ where: { interviewId: it.id, deletedAt: null } });
  return (
    <WorkerSubpage title="Screening interview">
      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Interview complete</h2>
          {it.band && <Pill tone={it.band === "NEEDS_CONVERSATION" ? "amber" : "green"}>{BAND_LABELS[it.band as Band]}</Pill>}
        </div>
        {it.status === "NEEDS_HUMAN" ? (
          <p className="mt-2 text-sm text-muted">Thanks. A trainer will read your answers and add your summary within two working days.</p>
        ) : (
          <p className="mt-2 text-sm">{r?.summary}</p>
        )}
      </Card>
      {r && (
        <>
          {r.strengths.length > 0 && (
            <Card>
              <SectionTitle>Strengths</SectionTitle>
              <ul className="list-disc space-y-1 pl-5 text-sm">{r.strengths.map((x) => <li key={x}>{x}</li>)}</ul>
            </Card>
          )}
          {r.developmentAreas.length > 0 && (
            <Card>
              <SectionTitle>To strengthen</SectionTitle>
              <ul className="list-disc space-y-1 pl-5 text-sm">{r.developmentAreas.map((x) => <li key={x}>{x}</li>)}</ul>
            </Card>
          )}
          {r.tags.length > 0 && (
            <Card>
              <SectionTitle>Shown on your profile</SectionTitle>
              <div className="flex flex-wrap gap-1">{r.tags.map((t) => <Pill key={t} tone="blue">{TAG_LABELS[t] ?? t}</Pill>)}</div>
            </Card>
          )}
        </>
      )}
      {it.band === "NEEDS_CONVERSATION" && (
        <Card className="text-sm text-muted">A trainer will be in touch for a short chat about a couple of your answers. This doesn&apos;t stop you finishing the rest of your checklist.</Card>
      )}
      {recordings > 0 && (
        <Card className="text-sm">
          <p className="font-medium">Your recorded answers</p>
          <p className="mt-1 text-muted">{recordings} {recordings === 1 ? "recording is" : "recordings are"} kept for your RTO and CareMatch reviewers. Facilities never see them. Deleting them keeps your transcripts and your summary.</p>
          <form action={deleteInterviewClips} className="mt-2">
            <input type="hidden" name="interviewId" value={it.id} />
            <ConfirmSubmit label="Delete my recordings" variant="secondary" title="Delete your recorded answers?" body="Your transcripts and summary stay. The recordings can't be brought back." confirmLabel="Delete recordings" />
          </form>
        </Card>
      )}
      {sp.clipsDeleted && <Notice tone="green">Your recordings have been deleted.</Notice>}
      <p className="px-1 text-xs text-muted">
        Think something&apos;s wrong? Ask your trainer or reply to your CareMatch SMS and a person will review your answers. Facilities see your summary and tags, not your scores.
      </p>
    </WorkerSubpage>
  );
}
