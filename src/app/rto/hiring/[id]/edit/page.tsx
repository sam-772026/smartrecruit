import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { RtoShell } from "@/components/RtoShell";
import { Button, Card, SectionTitle } from "@/components/ui";
import { LIMITS, MAX_MODEL_ANSWER_CHARS, WEIGHT_LABELS, withTemplateGuide } from "@/lib/hiring/rubric";
import { roleDef, roleLocked } from "@/lib/hiring/store";
import { copyRole, saveRole } from "../../actions";
import { Flash, field } from "../../../_parts";

export const dynamic = "force-dynamic";

export default async function EditRolePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const { id } = await params;
  const sp = await searchParams;
  const role = await db.hiringRole.findUnique({ where: { id } });
  if (!role) notFound();
  const def = roleDef(role);
  const locked = await roleLocked(id);
  // Two blank rows to add more, within the limits.
  const qRows = [...def.questions.map((q) => withTemplateGuide(q, def.criteria)), ...Array.from({ length: Math.min(2, LIMITS.maxQuestions - def.questions.length) }, () => null)];
  const cRows = [...def.criteria, ...Array.from({ length: Math.min(2, LIMITS.maxCriteria - def.criteria.length) }, () => null)];

  return (
    <RtoShell>
      <Link href={`/rto/hiring/${role.id}`} className="text-sm text-accent-ink">← {role.title}</Link>
      <h1 className="mb-1 text-[22px] font-semibold tracking-tight">Questions and rubric</h1>
      <p className="mb-4 text-sm text-muted">
        {sp.new ? "This is a starting point for an office administrator. Edit anything, then save and open the role. " : ""}
        Every candidate gets the same questions so their scores can be compared. Blank rows are ignored.
      </p>
      <p className="mb-4 text-sm text-muted">
        <span className="font-medium text-ink">Answer guide.</span> Until AI scoring is switched on, each answer is checked against the key points and the model answer for its question, and each criterion is scored from the questions you tick under &ldquo;This question shows&rdquo;. Once AI is on, it uses the same guide.
      </p>
      <div className="mb-4 space-y-2">
        {sp.error && <Flash tone="red">{sp.error}</Flash>}
        {locked && (
          <Flash tone="red">
            Candidates have started this interview, so the questions and rubric are locked to keep scoring fair. You can still change the settings, the welcome text and the answer guide (model answers and what each question shows), then score everyone again. Make a copy to change the questions.
          </Flash>
        )}
      </div>

      <form action={saveRole} className="space-y-4">
        <input type="hidden" name="roleId" value={role.id} />
        <div className="space-y-4">
          <Card className="space-y-3 text-sm">
            <SectionTitle>Role</SectionTitle>
            <label className="block">
              Title
              <input name="title" defaultValue={def.title} disabled={locked} className={field} />
            </label>
            <label className="block">
              Welcome text candidates see first
              <textarea name="intro" defaultValue={def.intro} rows={3} className={field} />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block">
                Contact for adjustments
                <input name="contactEmail" type="email" defaultValue={role.contactEmail} className={field} />
              </label>
              <label className="block">
                Link lasts (days)
                <input name="linkDays" type="number" min={3} max={60} defaultValue={role.linkDays} className={field} />
              </label>
              <label className="block">
                Delete answers after (days)
                <input name="retainDays" type="number" min={30} max={730} defaultValue={role.retainDays} className={field} />
              </label>
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="allowVideo" defaultChecked={role.allowVideo} />
              Let candidates answer by video as well as typing (only the words are scored)
            </label>
          </Card>

          <Card className="space-y-4 text-sm">
            <SectionTitle>Questions ({LIMITS.minQuestions} to {LIMITS.maxQuestions})</SectionTitle>
            {qRows.map((q, i) => (
              <div key={q?.id ?? `new-${i}`} className="grid gap-2 border-t border-line pt-3 first:border-0 first:pt-0 md:grid-cols-5">
                <input type="hidden" name={`q_id_${i}`} value={q?.id ?? ""} />
                <label className="block md:col-span-3">
                  <span className="font-medium">Question {i + 1}</span>
                  <textarea name={`q_text_${i}`} defaultValue={q?.text ?? ""} rows={4} disabled={locked} placeholder={q ? "" : "Add a question"} className={field} />
                </label>
                <label className="block md:col-span-2">
                  <span className="font-medium">A strong answer covers</span> <span className="text-xs text-muted">(one per line, candidates don&apos;t see this)</span>
                  <textarea name={`q_look_${i}`} defaultValue={q?.lookFor.join("\n") ?? ""} rows={4} disabled={locked} className={field} />
                </label>
                <label className="block md:col-span-3">
                  <span className="font-medium">Model answer</span> <span className="text-xs text-muted">(optional, candidates don&apos;t see this)</span>
                  <textarea name={`q_model_${i}`} defaultValue={q?.modelAnswer ?? ""} rows={4} maxLength={MAX_MODEL_ANSWER_CHARS} placeholder="An example of a strong answer, in the words you'd hope to hear" className={field} />
                </label>
                <fieldset className="md:col-span-2">
                  <legend className="font-medium">This question shows</legend>
                  {def.criteria.length === 0 ? (
                    <p className="text-xs text-muted">Save the rubric first, then link criteria here.</p>
                  ) : (
                    <div className="mt-1 space-y-1">
                      {def.criteria.map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-[13px]">
                          <input type="checkbox" name={`q_crit_${i}`} value={c.id} defaultChecked={q?.criteria?.includes(c.id) ?? false} /> {c.name}
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>
              </div>
            ))}
          </Card>

          <Card className="space-y-3 text-sm">
            <SectionTitle>Scoring rubric ({LIMITS.minCriteria} to {LIMITS.maxCriteria} criteria)</SectionTitle>
            <p className="text-xs text-muted">Each criterion is scored 1 to 4 across all answers. The overall score weights essential criteria three times as much as nice-to-haves. Keep criteria about the job, not the person.</p>
            {cRows.map((c, i) => (
              <div key={c?.id ?? `new-${i}`} className="grid gap-2 md:grid-cols-12">
                <input type="hidden" name={`c_id_${i}`} value={c?.id ?? ""} />
                <input name={`c_name_${i}`} defaultValue={c?.name ?? ""} placeholder="Criterion" disabled={locked} className={`${field} md:col-span-3`} />
                <input name={`c_desc_${i}`} defaultValue={c?.description ?? ""} placeholder="What good looks like" disabled={locked} className={`${field} md:col-span-7`} />
                <select name={`c_weight_${i}`} defaultValue={c?.weight ?? 2} disabled={locked} className={`${field} md:col-span-2`}>
                  {([3, 2, 1] as const).map((w) => (
                    <option key={w} value={w}>{WEIGHT_LABELS[w]}</option>
                  ))}
                </select>
              </div>
            ))}
          </Card>
        </div>
        <div className="flex gap-2">
          <Button>Save</Button>
          <Link href={`/rto/hiring/${role.id}`} className="rounded-control px-3 py-2 text-sm font-semibold text-muted">Cancel</Link>
        </div>
      </form>
      {locked && (
        <form action={copyRole} className="mt-4">
          <input type="hidden" name="roleId" value={role.id} />
          <Button variant="secondary">Make a copy to change the questions</Button>
        </form>
      )}
    </RtoShell>
  );
}
