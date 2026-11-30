import Link from "next/link";
import { requireSession } from "@/lib/session";
import { workerUpskill } from "@/lib/upskill-store";
import { TIER_NAMES, lcFirst, tierPerks, type CourseKind, type CourseLike } from "@/lib/upskill";
import { RENEWABLE } from "@/lib/alerts";
import type { CredentialType } from "@/lib/compliance";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, Pill, Progress, SectionTitle } from "@/components/ui";
import { cancelEnrolment, enrolCourse } from "./actions";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<CourseKind, string> = { REFRESHER: "Refreshers", CPD: "Short CPD modules", ACCREDITED: "Accredited units" };
const STATUS: Record<string, { label: string; tone: "green" | "amber" | "grey" }> = {
  ENROLLED: { label: "Enrolled", tone: "green" },
  REQUESTED: { label: "Requested, campus will call", tone: "amber" },
  COMPLETED: { label: "Completed", tone: "grey" },
};

export default async function CoursesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireSession("worker");
  const sp = await searchParams;
  const now = new Date();
  const up = await workerUpskill(session.id, now);
  const s = up.settings;
  const enrolledIds = new Set(up.enrolments.map((e) => e.courseId));
  const perks = tierPerks(s);
  const thresholds = [0, s.tier1Shifts, s.tier2Shifts, s.tier3Shifts];

  return (
    <WorkerSubpage title="Courses">
      {sp.enrolled && <Banner>You&apos;re enrolled. It&apos;s free because you&apos;re working with us.</Banner>}
      {sp.requested && <Banner>Place requested. The campus will contact you about payment and start dates.</Banner>}
      {sp.cancelled && <Banner>Cancelled.</Banner>}
      {sp.error && <Banner tone="red">{sp.error}</Banner>}

      <Card>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-zinc-500">Your training perks</p>
            <p className="text-lg font-semibold">{TIER_NAMES[up.tier]}</p>
          </div>
          <Pill tone={up.tier ? "green" : "grey"}>{up.shifts} shift{up.shifts === 1 ? "" : "s"} in {s.windowDays} days</Pill>
        </div>
        <p className="mt-1 text-sm text-zinc-600">{perks[up.tier]}</p>
        {up.next && (
          <>
            <div className="mt-3">
              <Progress value={up.shifts - thresholds[up.tier]} max={thresholds[up.next.tier] - thresholds[up.tier]} />
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              {up.next.needed} more shift{up.next.needed === 1 ? "" : "s"} to reach <b>{TIER_NAMES[up.next.tier]}</b>: {lcFirst(perks[up.next.tier])}.
            </p>
          </>
        )}
        <details className="mt-3 text-xs text-zinc-500">
          <summary className="cursor-pointer font-medium text-brand-700">How it works</summary>
          <ul className="mt-2 space-y-1">
            <li>We count shifts you&apos;ve finished in the last {s.windowDays} days, so it goes up and down as you work.</li>
            <li>{s.tier1Shifts}+ shifts: {lcFirst(perks[1])}.</li>
            <li>{s.tier2Shifts}+ shifts: {lcFirst(perks[2])}.</li>
            <li>{s.tier3Shifts}+ shifts: {lcFirst(perks[3])}.</li>
            <li>Paid places are never charged in the app. The campus contacts you first.</li>
          </ul>
        </details>
      </Card>

      {up.recs.length > 0 && (
        <section>
          <SectionTitle>Suggested for you</SectionTitle>
          <div className="space-y-3">
            {up.recs.map((r) => (
              <CourseCard key={r.course.id} course={r.course} reason={r.reason} price={up.price(r.course)} enrolled={enrolledIds.has(r.course.id)} highlight />
            ))}
          </div>
        </section>
      )}

      {up.enrolments.length > 0 && (
        <Card>
          <SectionTitle>My courses</SectionTitle>
          <ul className="divide-y divide-black/5">
            {up.enrolments.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <p className="font-medium">{e.course.title}</p>
                  <Pill tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Pill>
                </div>
                {e.status !== "COMPLETED" && (
                  <form action={cancelEnrolment}>
                    <input type="hidden" name="enrolmentId" value={e.id} />
                    <button className="text-xs text-zinc-500 underline">Cancel</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(["REFRESHER", "CPD", "ACCREDITED"] as const).map((kind) => {
        const list = up.courses.filter((c) => c.kind === kind);
        if (!list.length) return null;
        return (
          <section key={kind}>
            <SectionTitle>{KIND_LABEL[kind]}</SectionTitle>
            <div className="space-y-3">
              {list.map((c) => (
                <CourseCard key={c.id} course={c} price={up.price(c)} enrolled={enrolledIds.has(c.id)} />
              ))}
            </div>
          </section>
        );
      })}
    </WorkerSubpage>
  );
}

function CourseCard({ course, price, reason, enrolled, highlight }: {
  course: CourseLike;
  price: { cents: number; full: number; label: string; unlock: string | null };
  reason?: string;
  enrolled: boolean;
  highlight?: boolean;
}) {
  const sessionType = course.credentialType && RENEWABLE[course.credentialType as CredentialType] ? course.credentialType : null;
  const free = price.cents === 0;
  return (
    <Card className={highlight ? "border-brand-200" : ""}>
      {reason && <p className="mb-1 text-xs font-semibold text-brand-700">{reason}</p>}
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-medium">{course.title}</p>
          <p className="text-xs text-zinc-500">{[course.unitCode, course.durationLabel].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-right">
          <Pill tone={free ? "green" : "grey"}>{price.label}</Pill>
          {free && price.full > 0 && <p className="mt-0.5 text-[11px] text-zinc-400 line-through">${price.full / 100}</p>}
        </div>
      </div>
      <p className="mt-1 text-sm text-zinc-600">{course.description}</p>
      {price.unlock && <p className="mt-1 text-xs text-amber-800">{price.unlock}</p>}
      <div className="mt-2">
        {enrolled ? (
          <span className="text-xs font-semibold text-emerald-700">In my courses ✓</span>
        ) : sessionType ? (
          <Link href={`/worker/refresher?type=${sessionType}`} className="inline-block rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white">
            Pick a session
          </Link>
        ) : (
          <form action={enrolCourse}>
            <input type="hidden" name="courseId" value={course.id} />
            <Button className="px-3 py-1.5 text-xs" variant={free ? "primary" : "secondary"}>{free ? "Enrol free" : "Request a place"}</Button>
          </form>
        )}
      </div>
    </Card>
  );
}

function Banner({ tone = "green", children }: { tone?: "green" | "red"; children: React.ReactNode }) {
  const c = tone === "green" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900";
  return <p className={`rounded-lg border px-3 py-2 text-sm ${c}`}>{children}</p>;
}
