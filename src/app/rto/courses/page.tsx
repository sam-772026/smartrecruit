import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { activeShiftCounts, loadUpskillSettings } from "@/lib/upskill-store";
import { TIER_NAMES, lcFirst, dollars, tierFor, tierPerks } from "@/lib/upskill";
import { SKILL_LABELS } from "@/lib/matching";
import { CREDENTIAL_LABELS } from "@/lib/compliance";
import { fmtDay } from "@/lib/time";
import { RtoShell } from "@/components/RtoShell";
import { Button, Card, Notice, PageHeader, Pill, SectionTitle, textareaClass } from "@/components/ui";
import { addCourse, decideRequest, saveUpskillSettings, toggleCourse } from "./actions";
import { Flash, field } from "../_parts";

export const dynamic = "force-dynamic";

const narrow = field.replace("w-full", "");

const KIND: Record<string, string> = { REFRESHER: "Refresher", CPD: "CPD", ACCREDITED: "Accredited" };
const FREE_FROM: Record<string, string> = { REFRESHER: "Active", CPD: "Regular", ACCREDITED: "" };

export default async function CoursesAdmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const sp = await searchParams;
  const now = new Date();
  const s = await loadUpskillSettings();
  const [courses, requests, workers, counts] = await Promise.all([
    db.course.findMany({ include: { enrolments: { where: { status: { not: "CANCELLED" } }, select: { status: true } } }, orderBy: [{ kind: "asc" }, { title: "asc" }] }),
    db.courseEnrolment.findMany({ where: { status: "REQUESTED" }, include: { course: true, worker: { select: { name: true, phone: true } } }, orderBy: { createdAt: "asc" } }),
    db.worker.findMany({ where: { stage: { in: ["JOB_READY", "ACTIVE", "EMPLOYED"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    activeShiftCounts(s, now),
  ]);
  const perks = tierPerks(s);
  const byTier = [0, 1, 2, 3].map((t) => workers.filter((w) => tierFor(counts.get(w.id) ?? 0, s) === t));

  return (
    <RtoShell>
      <PageHeader title="Courses" subtitle="Free and discounted training for students who work shifts, and requests for paid places." />
      <div className="space-y-6">
        {sp.saved && <Flash tone="green">Saved. Workers see the new thresholds straight away.</Flash>}
        {sp.added && <Flash tone="green">Course added to the catalogue.</Flash>}
        {sp.decided && <Flash tone="green">Done. The student has been told.</Flash>}
        {sp.error && <Flash tone="red">{sp.error}</Flash>}

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <SectionTitle>Free training for active workers</SectionTitle>
            <p className="mb-3 text-sm text-muted">A worker is active when they finish shifts through CareMatch. The more shifts in the window, the more training is free.</p>
            <form action={saveUpskillSettings} className="space-y-3 text-sm">
              <label className="block">
                Count completed shifts in the last
                <span className="ml-2 inline-flex items-center gap-1"><input name="windowDays" type="number" min={7} max={365} defaultValue={s.windowDays} className={`${narrow} w-20`} /> days</span>
              </label>
              <TierRow name="tier1Shifts" value={s.tier1Shifts} label={`${TIER_NAMES[1]}: ${lcFirst(perks[1])}`} />
              <TierRow name="tier2Shifts" value={s.tier2Shifts} label={`${TIER_NAMES[2]}: ${lcFirst(perks[2])}`} />
              <TierRow name="tier3Shifts" value={s.tier3Shifts} label={`${TIER_NAMES[3]}: free refreshers and CPD, plus a discount on accredited units`} />
              <label className="block">
                Accredited discount for {TIER_NAMES[3]}
                <span className="ml-2 inline-flex items-center gap-1"><input name="tier3DiscountPct" type="number" min={0} max={100} defaultValue={s.tier3DiscountPct} className={`${narrow} w-20`} /> %</span>
              </label>
              <Notice tone="amber">
                Check the accredited discount against your fee and marketing policies before using it. The Standards for RTOs limit inducements to enrol in accredited training. Set it to 0% to turn it off.
              </Notice>
              <Button>Save thresholds</Button>
            </form>
          </Card>

          <Card>
            <SectionTitle>Workers by tier, right now</SectionTitle>
            <ul className="space-y-3 text-sm">
              {[3, 2, 1, 0].map((t) => (
                <li key={t}>
                  <div className="flex items-center justify-between">
                    <b className="font-semibold">{TIER_NAMES[t]}</b>
                    <Pill tone={t ? "green" : "grey"}>{byTier[t].length}</Pill>
                  </div>
                  <p className="text-xs text-muted">{byTier[t].map((w) => `${w.name} (${counts.get(w.id) ?? 0})`).join(", ") || "Nobody"}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-faint">Job-ready, active and employed students. Numbers in brackets are completed shifts in the last {s.windowDays} days.</p>
          </Card>
        </div>

        <Card className="p-0">
          <div className="border-b border-line px-4 py-3">
            <h2 className="font-semibold">Paid place requests</h2>
            <p className="text-xs text-muted">Nothing is charged in the app. Call the student, take payment your usual way, then confirm the place.</p>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <tbody>
              {requests.length === 0 && <tr><td className="px-4 py-3 text-muted">No requests waiting.</td></tr>}
              {requests.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="px-4 py-2"><b>{r.worker.name}</b><span className="block text-xs text-muted">{r.worker.phone}</span></td>
                  <td className="px-4 py-2">{r.course.title}<span className="block text-xs text-muted">{[r.course.unitCode, `requested ${fmtDay(r.createdAt)}`].filter(Boolean).join(" · ")}</span></td>
                  <td className="px-4 py-2">{dollars(r.priceCents)}{r.priceCents < r.course.priceCents && <span className="block text-xs text-muted">{TIER_NAMES[r.tier]} price</span>}</td>
                  <td className="px-4 py-2">
                    <div className="flex gap-2">
                      <form action={decideRequest}><input type="hidden" name="enrolmentId" value={r.id} /><input type="hidden" name="outcome" value="ENROLLED" /><Button size="sm">Paid, enrol</Button></form>
                      <form action={decideRequest}><input type="hidden" name="enrolmentId" value={r.id} /><input type="hidden" name="outcome" value="CANCELLED" /><Button size="sm" variant="secondary">Decline</Button></form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>

        <Card className="p-0">
          <div className="border-b border-line px-4 py-3">
            <h2 className="font-semibold">Course catalogue</h2>
            <p className="text-xs text-muted">Prices are full prices. Workers see what they&apos;d pay at their tier. Hidden courses aren&apos;t shown to workers.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface text-left text-xs font-medium text-muted">
                <tr><th className="px-4 py-2">Course</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Full price</th><th className="px-4 py-2">Free from</th><th className="px-4 py-2">Builds</th><th className="px-4 py-2">Places</th><th className="px-4 py-2"></th></tr>
              </thead>
              <tbody>
                {courses.map((c) => (
                  <tr key={c.id} className={`border-t border-line ${c.active ? "" : "text-faint"}`}>
                    <td className="px-4 py-2 font-medium">{c.title}<span className="block text-xs font-normal text-muted">{[c.unitCode, c.durationLabel].filter(Boolean).join(" · ")}</span></td>
                    <td className="px-4 py-2">{KIND[c.kind]}</td>
                    <td className="px-4 py-2">{dollars(c.priceCents)}</td>
                    <td className="px-4 py-2 text-xs">{FREE_FROM[c.kind] ? `${FREE_FROM[c.kind]} (${c.kind === "REFRESHER" ? s.tier1Shifts : s.tier2Shifts}+ shifts)` : s.tier3DiscountPct ? `${s.tier3DiscountPct}% off at ${s.tier3Shifts}+` : "Never"}</td>
                    <td className="px-4 py-2 text-xs">{c.credentialType ? `Renews ${CREDENTIAL_LABELS[c.credentialType]}` : c.skill ? SKILL_LABELS[c.skill] : "—"}</td>
                    <td className="px-4 py-2">{c.enrolments.length}</td>
                    <td className="px-4 py-2"><form action={toggleCourse}><input type="hidden" name="courseId" value={c.id} /><button className="text-xs font-medium text-accent-ink hover:underline">{c.active ? "Hide" : "Show"}</button></form></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <SectionTitle>Add a course</SectionTitle>
          <form action={addCourse} className="grid gap-3 text-sm sm:grid-cols-2">
            <label>Title<input name="title" required className={field} /></label>
            <label>Type
              <select name="kind" className={field} defaultValue="CPD">
                <option value="REFRESHER">Refresher (free from {TIER_NAMES[1]})</option>
                <option value="CPD">CPD module (free from {TIER_NAMES[2]})</option>
                <option value="ACCREDITED">Accredited unit (paid, discount at {TIER_NAMES[3]})</option>
              </select>
            </label>
            <label>Full price ($)<input name="price" type="number" min={0} step="1" required className={field} /></label>
            <label>Length<input name="duration" placeholder="2 hours online" className={field} /></label>
            <label>Unit code<input name="unitCode" placeholder="Accredited units only" className={field} /></label>
            <label>Skill it builds
              <select name="skill" className={field} defaultValue="">
                <option value="">None</option>
                {Object.entries(SKILL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>Credential it renews
              <select name="credentialType" className={field} defaultValue="">
                <option value="">None</option>
                {Object.entries(CREDENTIAL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="sm:col-span-2">Description<textarea name="description" rows={2} className={textareaClass} /></label>
            <div className="sm:col-span-2"><Button>Add course</Button></div>
          </form>
        </Card>
      </div>
    </RtoShell>
  );
}

function TierRow({ name, value, label }: { name: string; value: number; label: string }) {
  return (
    <label className="flex items-center gap-2">
      <input name={name} type="number" min={1} max={100} defaultValue={value} className={`${narrow} mt-0 w-20 shrink-0`} />
      <span>+ shifts · {label}</span>
    </label>
  );
}
