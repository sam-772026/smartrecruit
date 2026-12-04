import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { fmtDay } from "@/lib/time";
import { RtoShell } from "@/components/RtoShell";
import { buttonClass, Button, Card, Pill, SectionTitle } from "@/components/ui";
import { ROLE_BAND_LABELS, ROLE_BAND_TONES, rankCandidates, type RoleBand } from "@/lib/hiring/rubric";
import { applyUrl, candidateAnswers, candidateResult, roleDef, shareUrl } from "@/lib/hiring/store";
import { GUIDE_SCORER, getRoleScorer } from "@/lib/hiring/scorer";
import { inviteAction, reissueAction, rescoreAllAction, setRoleOpen, setShareLink } from "../actions";
import { Flash, field } from "../../_parts";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = { INVITED: "Link sent, not opened", STARTED: "In progress", SUBMITTED: "Scoring", NEEDS_HUMAN: "Read answers (not scored)" };
const DECISION: Record<string, { label: string; tone: "green" | "grey" }> = {
  NEXT_ROUND: { label: "Invite to interview", tone: "green" },
  NOT_PROGRESSING: { label: "Not progressing", tone: "grey" },
};

export default async function RolePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const { id } = await params;
  const sp = await searchParams;
  const role = await db.hiringRole.findUnique({ where: { id }, include: { candidates: true } });
  if (!role) notFound();
  const def = roleDef(role);
  const ranked = rankCandidates(role.candidates);
  const scored = ranked.filter((c) => c.status === "SCORED" || c.status === "NEEDS_HUMAN");
  const pending = ranked.filter((c) => c.status !== "SCORED" && c.status !== "NEEDS_HUMAN");
  const now = new Date();
  const usingGuide = getRoleScorer().name === GUIDE_SCORER;

  return (
    <RtoShell>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/rto/hiring" className="text-sm text-accent-ink">← Staff hiring</Link>
          <h1 className="text-[22px] font-semibold tracking-tight">{role.title}</h1>
          <p className="text-sm text-muted">
            {def.questions.length} questions · {def.criteria.length} scoring criteria · links last {role.linkDays} days · answers deleted {role.retainDays} days after submitting
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`/rto/hiring/${role.id}/edit`} className={buttonClass("secondary")}>Questions and rubric</Link>
          <form action={setRoleOpen}>
            <input type="hidden" name="roleId" value={role.id} />
            <input type="hidden" name="open" value={role.status === "OPEN" ? "0" : "1"} />
            <Button variant={role.status === "OPEN" ? "secondary" : "primary"}>{role.status === "OPEN" ? "Close role" : "Open role"}</Button>
          </form>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4">
          {sp.token && (
            <Card className="border-ok/30 bg-ok-soft text-sm">
              <p className="font-semibold">Send this link to {sp.for}</p>
              <p className="mt-2 break-all rounded bg-raised p-2 font-mono text-xs">{applyUrl(sp.token)}</p>
              <p className="mt-2 text-xs text-ink">
                {sp.emailed ? "We've emailed it to them too. " : ""}It&apos;s private to them and lasts {role.linkDays} days. It isn&apos;t stored, so copy it now; you can issue a new one if it&apos;s lost.
              </p>
            </Card>
          )}
          {sp.error && <Flash tone="red">{sp.error}</Flash>}
          {sp.saved && <Flash tone="green">Saved.</Flash>}
          {sp.deleted && <Flash tone="green">Candidate and all their answers deleted.</Flash>}
          {sp.rescored && <Flash tone="green">Scored {sp.rescored} candidate{sp.rescored === "1" ? "" : "s"} again.</Flash>}
          <Card>
            <SectionTitle>Invite a shortlisted candidate</SectionTitle>
            {role.status !== "OPEN" ? (
              <p className="text-sm text-muted">Check the questions and rubric, then open the role to start sending links.</p>
            ) : (
              <form action={inviteAction} className="space-y-3 text-sm">
                <input type="hidden" name="roleId" value={role.id} />
                <input name="name" required placeholder="Full name" className={field} />
                <input name="email" type="email" required placeholder="Email" className={field} />
                <Button className="w-full">Create private link</Button>
              </form>
            )}
          </Card>
          <Card>
            <SectionTitle>Sign-up link</SectionTitle>
            {role.shareCode ? (
              <div className="space-y-3 text-sm">
                <p className="text-muted">Post this in a job ad or send it to anyone. People enter their name, email and mobile, confirm their email with a code, and go straight to the questions. They come back the same way.</p>
                <p className="select-all break-all rounded bg-surface p-2 font-mono text-xs">{shareUrl(role.shareCode)}</p>
                <form action={setShareLink}>
                  <input type="hidden" name="roleId" value={role.id} />
                  <input type="hidden" name="on" value="0" />
                  <Button variant="secondary" size="sm">Turn off this link</Button>
                </form>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <p className="text-muted">One link for everyone, instead of a private link for each person. Handy for a job ad.</p>
                {role.status === "OPEN" ? (
                  <form action={setShareLink}>
                    <input type="hidden" name="roleId" value={role.id} />
                    <input type="hidden" name="on" value="1" />
                    <Button variant="secondary" size="sm">Make a sign-up link</Button>
                  </form>
                ) : <p className="text-muted">Open the role first.</p>}
              </div>
            )}
          </Card>
          <Card className="text-xs text-muted">
            <p className="font-semibold text-ink">How scoring works</p>
            {usingGuide ? (
              <p className="mt-1">
                AI scoring isn&apos;t switched on yet, so each answer is checked against your answer guide: the key points and model answer for each question. It matches key words, so read the answers before deciding. Only the words are scored (typed, or the version of a spoken answer the candidate typed). Bands are a sorting aid: a person decides who goes through.
              </p>
            ) : (
              <p className="mt-1">
                AI reads only the words of each answer (typed, or the transcript the candidate checked) and scores them against your rubric and answer guide. It never sees faces, voices, names or emails. Bands are a sorting aid: a person decides who goes through.
              </p>
            )}
            <p className="mt-2">
              <Link href={`/rto/hiring/${role.id}/edit`} className="text-accent-ink">Edit the answer guide</Link>
            </p>
            {scored.length > 0 && (
              <form action={rescoreAllAction} className="mt-3">
                <input type="hidden" name="roleId" value={role.id} />
                <Button variant="secondary" className="w-full">Score everyone again</Button>
              </form>
            )}
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card className="p-0">
            <div className="border-b border-line px-4 py-3">
              <h2 className="font-semibold">Ranked results</h2>
              <p className="text-xs text-muted">Highest score first. Open a candidate to read their answers and the suggested follow-up questions.</p>
            </div>
            {scored.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">No completed interviews yet.</p>
            ) : (
              <ol className="divide-y divide-line">
                {scored.map((c, i) => {
                  const r = candidateResult(c);
                  const band = c.band as RoleBand | null;
                  return (
                    <li key={c.id}>
                      <Link href={`/rto/hiring/${role.id}/c/${c.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-surface">
                        <span className="w-6 pt-0.5 text-right text-sm font-semibold text-faint">{c.status === "SCORED" ? i + 1 : "–"}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{c.name}</span>
                            {band && <Pill tone={ROLE_BAND_TONES[band]}>{ROLE_BAND_LABELS[band]}</Pill>}
                            {c.status === "NEEDS_HUMAN" && <Pill tone="amber">{STATUS_LABEL.NEEDS_HUMAN}</Pill>}
                            {c.decision && <Pill tone={DECISION[c.decision].tone}>{DECISION[c.decision].label}</Pill>}
                          </div>
                          {r && <p className="mt-1 line-clamp-2 text-sm text-muted">{r.summary}</p>}
                          <p className="mt-1 text-xs text-muted">Submitted {c.submittedAt ? fmtDay(c.submittedAt) : "–"}</p>
                        </div>
                        {c.score !== null && <span className="text-2xl font-semibold tabular-nums">{c.score}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>

          {pending.length > 0 && (
            <Card className="p-0">
              <div className="border-b border-line px-4 py-3">
                <h2 className="font-semibold">Waiting on candidates</h2>
              </div>
              <ul className="divide-y divide-line text-sm">
                {pending.map((c) => {
                  const expired = !c.expiresAt || c.expiresAt < now;
                  return (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <div>
                        <p className="font-medium">{c.name}</p>
                        <p className="text-xs text-muted">
                          {c.email} · {STATUS_LABEL[c.status]}
                          {c.status === "STARTED" && ` (${candidateAnswers(c).length} of ${def.questions.length} answered)`}
                          {c.expiresAt && ` · ${expired ? "link expired" : `link expires ${fmtDay(c.expiresAt)}`}`}
                        </p>
                      </div>
                      {(c.status === "INVITED" || c.status === "STARTED") && (
                        <form action={reissueAction}>
                          <input type="hidden" name="candidateId" value={c.id} />
                          <Button variant="ghost">New link</Button>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </RtoShell>
  );
}
