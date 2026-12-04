import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { formatMobile } from "@/lib/member-auth";
import { fmtDay } from "@/lib/time";
import { RtoShell } from "@/components/RtoShell";
import { Button, Card, EmptyState, PageHeader, Pill, SectionTitle, fieldClass } from "@/components/ui";
import { FormMessage } from "@/components/AuthShell";
import { approveSignupLink, approveSignupNew, declineSignup } from "../accounts-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Student sign-ups · CareMatch" };

const fmtDob = (d: Date | null) => (d ? d.toLocaleDateString("en-AU", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }) : "not given");

/**
 * Students who signed up but couldn't be matched to their record automatically (student ID and date
 * of birth). Staff link them to the right record, add them as new, or decline.
 */
export default async function Signups({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const sp = await searchParams;
  const [pending, recent] = await Promise.all([
    db.studentSignup.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" } }),
    db.studentSignup.findMany({ where: { status: { not: "PENDING" } }, orderBy: { decidedAt: "desc" }, take: 15 }),
  ]);
  // Records each sign-up might belong to: the same student ID, or the same name, not yet signed up.
  const ids = pending.map((p) => p.studentId).filter((x): x is string => Boolean(x));
  const names = pending.map((p) => p.name);
  const candidates = await db.worker.findMany({
    where: { OR: [{ studentId: { in: ids } }, ...names.map((n) => ({ name: { equals: n, mode: "insensitive" as const } }))] },
    select: { id: true, name: true, studentId: true, email: true, dateOfBirth: true, signedUpAt: true, cohort: { select: { course: true, intake: true } } },
  });

  return (
    <RtoShell>
      <PageHeader title="Student sign-ups" subtitle="Students who signed up but didn't match a student record on their own. Most students go straight in when their student ID and date of birth match your VETtrak import." />
      <FormMessage error={sp.error} ok={sp.ok} />
      <section className="mt-4">
        <SectionTitle>Waiting for you ({pending.length})</SectionTitle>
        {pending.length === 0 ? (
          <Card><EmptyState icon="checkCircle" title="Nothing waiting">Sign-ups that need a check show up here, and admins get an email.</EmptyState></Card>
        ) : (
          <div className="space-y-3">
            {pending.map((p) => {
              const matches = candidates.filter((w) => (p.studentId && w.studentId === p.studentId) || w.name.toLowerCase() === p.name.toLowerCase());
              return (
                <Card key={p.id}>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="min-w-0 text-sm">
                      <p className="text-base font-semibold">{p.name}</p>
                      <p className="text-muted">{p.email} · {formatMobile(p.phone)}</p>
                      <p className="mt-1">Student ID <span className="font-medium">{p.studentId ?? "not given"}</span> · born {fmtDob(p.dateOfBirth)}</p>
                      <p className="mt-2 rounded-control bg-warn-soft px-3 py-2">{p.reason}</p>
                      <p className="mt-2 text-xs text-muted">Signed up {fmtDay(p.createdAt)}. Email confirmed with a code; privacy notice agreed.</p>
                    </div>
                    <div className="space-y-2 text-sm">
                      {matches.length > 0 && <p className="font-medium">Possible records</p>}
                      {matches.map((w) => (
                        <form key={w.id} action={approveSignupLink} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line p-2.5">
                          <input type="hidden" name="signupId" value={p.id} />
                          <input type="hidden" name="workerId" value={w.id} />
                          <span className="min-w-0">
                            <span className="block font-medium">{w.name} {w.signedUpAt && <Pill tone="amber" className="ml-1">Already has an account</Pill>}</span>
                            <span className="block text-xs text-muted">
                              {w.studentId ?? "no student ID"} · born {fmtDob(w.dateOfBirth)}{w.cohort ? ` · ${w.cohort.course.split(" ")[0]} ${w.cohort.intake}` : ""}
                            </span>
                          </span>
                          <Button size="sm">Link to this record</Button>
                        </form>
                      ))}
                      <form action={approveSignupNew}>
                        <input type="hidden" name="signupId" value={p.id} />
                        <Button variant="secondary" size="sm" className="w-full">{matches.length ? "None of these: add as a new student" : "Add as a new student"}</Button>
                      </form>
                      <details>
                        <summary className="cursor-pointer text-muted">Decline</summary>
                        <form action={declineSignup} className="mt-2 space-y-2">
                          <input type="hidden" name="signupId" value={p.id} />
                          <input name="note" maxLength={500} placeholder="Reason, emailed to them (optional)" className={fieldClass} />
                          <Button variant="danger" size="sm">Decline</Button>
                        </form>
                      </details>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>
      {recent.length > 0 && (
        <section className="mt-8">
          <SectionTitle>Recently decided</SectionTitle>
          <Card className="divide-y divide-line p-0 text-sm">
            {recent.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <span>{r.name} <span className="text-muted">· {r.email}</span></span>
                <span className="text-muted">
                  <Pill tone={r.status === "APPROVED" ? "green" : "red"}>{r.status === "APPROVED" ? "Approved" : "Declined"}</Pill> by {r.decidedBy} {r.decidedAt ? fmtDay(r.decidedAt) : ""}
                </span>
              </div>
            ))}
          </Card>
        </section>
      )}
    </RtoShell>
  );
}
