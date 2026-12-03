import Link from "next/link";
import { db } from "@/lib/db";
import { Button, Card, Notice, Progress, textareaClass } from "@/components/ui";
import { LIMITS, nextQuestion } from "@/lib/hiring/rubric";
import { candidateAnswers, findCandidateByToken, linkState, roleDef } from "@/lib/hiring/store";
import { answerAction, consentAction, submitAction, withdrawAction } from "../actions";
import { CandidateRecorder } from "./CandidateRecorder";
import { candidateNotice } from "@/lib/hiring/notice";

export const dynamic = "force-dynamic";


function Shell({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-8 pb-safe">
      {title && <p className="text-[13px] font-medium text-accent-ink">Interview · {title}</p>}
      {children}
    </main>
  );
}

function Withdraw({ token }: { token: string }) {
  return (
    <details className="text-sm text-muted">
      <summary className="cursor-pointer">Withdraw instead</summary>
      <form action={withdrawAction} className="mt-2 space-y-2">
        <input type="hidden" name="token" value={token} />
        <label className="flex items-start gap-2">
          <input type="checkbox" name="confirm" className="mt-1" /> Withdraw my application and delete my answers and recordings.
        </label>
        <Button variant="secondary">Withdraw</Button>
      </form>
    </details>
  );
}

export default async function ApplyPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const c = await findCandidateByToken(token);
  const state = linkState(c);

  if (!c || state !== "open") {
    const msg = {
      missing: "This link isn't valid or has already been used. If you've submitted your answers, there's nothing more to do.",
      expired: "This link has expired. Please contact us if you'd still like to do the interview.",
      closed: "This role is no longer taking interviews.",
      submitted: "Your answers are already in. Thanks!",
      open: "",
    }[state];
    return (
      <Shell title={c?.role.title}>
        <Card>
          <p className="text-sm">{msg}</p>
          {c && <p className="mt-2 text-sm text-muted">Contact: {c.role.contactEmail}</p>}
        </Card>
      </Shell>
    );
  }

  const role = c.role;
  const def = roleDef(role);
  const answers = candidateAnswers(c);
  const error = sp.error && <Notice tone="red">{sp.error}</Notice>;

  // 1. Notice and consent.
  if (c.status === "INVITED") {
    const notice = candidateNotice();
    return (
      <Shell title={role.title}>
        <Card>
          <h1 className="text-xl font-semibold tracking-tight">Hi {c.name.split(" ")[0]}</h1>
          <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{def.intro}</p>
          <p className="mt-3 text-sm text-muted">
            There are {def.questions.length} questions. {role.allowVideo ? "Type each answer, or record a short video if you'd rather talk it through. " : ""}
            There are no trick questions and no time limit on each one. This link works until {c.expiresAt?.toLocaleDateString("en-AU", { day: "numeric", month: "long" })}.
          </p>
        </Card>
        <Card className="space-y-2 text-sm text-muted">
          <p className="font-semibold text-ink">How your answers are used</p>
          <ul className="list-disc space-y-1 pl-4">
            {notice.ai ? (
              <li>Our hiring team reads your answers. An AI tool also scores the words against the same checklist for every candidate, to help us read consistently.</li>
            ) : (
              <li>Our hiring team reads your answers. Our system also checks the words against the same checklist for every candidate, to help us read consistently.</li>
            )}
            <li>
              Only your words are assessed. If you record a video, we never assess your face, voice, accent, appearance or manner
              {notice.ai ? ", and the AI never receives the video, your name or your email." : "."}
            </li>
            {notice.aiOffshore && (
              <li>To score them, the text of your answers (not your name, email or any video) is sent to our AI provider, Anthropic, which may process it outside Australia.</li>
            )}
            <li>A person makes every decision about who we invite to the next round.</li>
            <li>Your answers are stored in {notice.storedIn}, seen only by our hiring team, and deleted {role.retainDays} days after you submit. You can withdraw and delete them at any time before submitting, or ask us after.</li>
            <li>
              If you&apos;d prefer another format, or need an adjustment, email <a className="text-accent-ink underline" href={`mailto:${role.contactEmail}`}>{role.contactEmail}</a>. Choosing that won&apos;t count against you.
            </li>
          </ul>
        </Card>
        {error}
        <form action={consentAction} className="space-y-3">
          <input type="hidden" name="token" value={token} />
          <label className="flex items-start gap-3 rounded-card bg-raised p-3 text-sm">
            <input type="checkbox" name="consent" className="mt-1" />
            <span>I understand how my answers will be used and I&apos;m happy to continue.</span>
          </label>
          <Button size="lg" className="w-full">Start</Button>
        </form>
      </Shell>
    );
  }

  // 2. A question: the next one, or one they chose to change.
  const editing = sp.edit ? def.questions.find((q) => q.id === sp.edit) : null;
  const q = editing ?? nextQuestion(def.questions, answers);
  if (q) {
    const n = def.questions.indexOf(q) + 1;
    const existing = answers.find((a) => a.questionId === q.id);
    const clip = sp.clip && role.allowVideo ? await db.roleAnswerClip.findUnique({ where: { id: sp.clip } }) : null;
    const usableClip = clip && clip.candidateId === c.id && clip.questionId === q.id && !clip.deletedAt ? clip : null;
    const video = sp.mode === "video" && role.allowVideo;
    const draft = sp.draft ?? (usableClip ? usableClip.transcript ?? "" : existing && !sp.clip ? existing.answer : "");
    return (
      <Shell title={role.title}>
        <div>
          <p className="mb-1 text-xs text-muted">Question {n} of {def.questions.length}</p>
          <Progress value={answers.length} max={def.questions.length} />
        </div>
        <Card>
          <p className="font-medium">{q.text}</p>
        </Card>
        {error}
        {video ? (
          <>
            <CandidateRecorder token={token} questionId={q.id} />
            <Link href={`/apply/${token}${editing ? `?edit=${q.id}` : ""}`} className="block text-center text-sm text-accent-ink">Type my answer instead</Link>
          </>
        ) : (
          <form action={answerAction} className="space-y-3">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="questionId" value={q.id} />
            {usableClip && <input type="hidden" name="clipId" value={usableClip.id} />}
            {usableClip && (
              <p className="rounded-control bg-info-soft px-3 py-2 text-sm text-ink">
                {usableClip.transcript
                  ? "Here's the text of your recording. Fix anything we misheard; this text is what's assessed."
                  : "Your recording is saved. Please type a short version of what you said below; this text is what's assessed."}
              </p>
            )}
            <textarea name="answer" defaultValue={draft} rows={9} required minLength={LIMITS.minAnswerChars} maxLength={LIMITS.maxAnswerChars} placeholder="Your answer" className={textareaClass} />
            <p className="text-xs text-muted">Write it the way you&apos;d explain it to a colleague. A few sentences is plenty.</p>
            <Button size="lg" className="w-full">{editing ? "Save changes" : n === def.questions.length ? "Save and review" : "Save and continue"}</Button>
            {role.allowVideo && (
              <Link href={`/apply/${token}?${new URLSearchParams({ mode: "video", ...(editing ? { edit: q.id } : {}) })}`} className="block text-center text-sm text-accent-ink">
                {usableClip ? "Record again" : "Answer by video instead"}
              </Link>
            )}
          </form>
        )}
        <p className="text-center text-xs text-muted">Your answers are saved as you go. Come back with the same link any time before it expires.</p>
        <Withdraw token={token} />
      </Shell>
    );
  }

  // 3. Review and submit.
  return (
    <Shell title={role.title}>
      <Card>
        <h1 className="text-xl font-semibold tracking-tight">Check your answers</h1>
        <p className="mt-1 text-sm text-muted">You can change any answer before you submit. After that, they&apos;re final.</p>
      </Card>
      {def.questions.map((qq, i) => {
        const a = answers.find((x) => x.questionId === qq.id);
        return (
          <Card key={qq.id} className="text-sm">
            <p className="font-medium">{i + 1}. {qq.text}</p>
            <p className="mt-2 whitespace-pre-wrap text-muted">{a?.answer}</p>
            <Link href={`/apply/${token}?edit=${qq.id}`} className="mt-2 inline-block text-accent-ink">Change</Link>
          </Card>
        );
      })}
      {error}
      <form action={submitAction}>
        <input type="hidden" name="token" value={token} />
        <Button size="lg" className="w-full">Submit my answers</Button>
      </form>
      <Withdraw token={token} />
    </Shell>
  );
}
