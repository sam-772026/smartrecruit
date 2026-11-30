import { requireSession } from "@/lib/session";
import { latestInterview, MIN_ANSWER_CHARS, interviewResult, type StoredAnswer } from "@/lib/screening";
import { BAND_LABELS, QUESTIONS, TAG_LABELS, type Band, type InterviewRole } from "@/lib/ai/rubric";
import { ROLE_LABELS } from "@/lib/compliance";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, Pill, Progress, SectionTitle } from "@/components/ui";
import { answerQuestion, beginInterview } from "../screening-actions";

export const dynamic = "force-dynamic";


export default async function InterviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("worker");
  const sp = await searchParams;
  const it = await latestInterview(s.id);

  if (!it) {
    return (
      <WorkerSubpage title="Screening interview">
        <Card>
          <h1 className="text-lg font-semibold">Five real situations, in your own words</h1>
          <p className="mt-2 text-sm text-zinc-600">
            You&apos;ll read five short scenarios from aged care or disability support and type what you would do. It takes 10 to 15 minutes. There are no trick questions.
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
          <p className="text-sm text-zinc-600">Spelling, grammar or how formal your writing is. Write the way you&apos;d explain it to a team leader.</p>
        </Card>
        <Card className="text-sm text-zinc-600">
          <p>
            AI suggests scores against a set rubric. A person at the RTO checks any borderline result and a sample of the rest. You&apos;ll see your summary afterwards and can ask us to review it.
          </p>
        </Card>
        <form action={beginInterview}>
          <Button className="w-full py-3">Start interview</Button>
        </form>
      </WorkerSubpage>
    );
  }

  const role = it.role as InterviewRole;
  const qs = QUESTIONS[role];
  const answers = it.answers as StoredAnswer[];

  if (it.status === "IN_PROGRESS") {
    const q = qs[answers.length];
    return (
      <WorkerSubpage title="Screening interview">
        <div>
          <p className="mb-1 text-xs text-zinc-500">
            Question {answers.length + 1} of {qs.length} · {ROLE_LABELS[role]}
          </p>
          <Progress value={answers.length} max={qs.length} />
        </div>
        <Card>
          <p className="text-base font-medium leading-relaxed">{q.text}</p>
        </Card>
        {sp.short && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Please add a bit more detail, at least a couple of sentences.</p>}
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
            className="w-full rounded-xl border border-zinc-300 bg-white p-3 text-base"
          />
          <Button className="w-full py-3">{answers.length + 1 === qs.length ? "Finish and get my summary" : "Next question"}</Button>
        </form>
      </WorkerSubpage>
    );
  }

  const r = interviewResult(it);
  return (
    <WorkerSubpage title="Screening interview">
      <Card>
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold">Interview complete</h1>
          {it.band && <Pill tone={it.band === "NEEDS_CONVERSATION" ? "amber" : "green"}>{BAND_LABELS[it.band as Band]}</Pill>}
        </div>
        {it.status === "NEEDS_HUMAN" ? (
          <p className="mt-2 text-sm text-zinc-600">Thanks. A trainer will read your answers and add your summary within two working days.</p>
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
        <Card className="text-sm text-zinc-600">A trainer will be in touch for a short chat about a couple of your answers. This doesn&apos;t stop you finishing the rest of your checklist.</Card>
      )}
      <p className="px-1 text-xs text-zinc-500">
        Think something&apos;s wrong? Ask your trainer or reply to your CareMatch SMS and a person will review your answers. Facilities see your summary and tags, not your scores.
      </p>
    </WorkerSubpage>
  );
}
