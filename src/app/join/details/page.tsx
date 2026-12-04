import Link from "next/link";
import { redirect } from "next/navigation";
import { readProof } from "@/lib/codes";
import { privacyFacts } from "@/lib/privacy";
import { WORKER_CONSENT_STATEMENT, workerSummary } from "@/content/privacy";
import { AuthShell, FormMessage } from "@/components/AuthShell";
import { Button, fieldClass, labelClass } from "@/components/ui";
import { joinDetails } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join CareMatch" };

/** A new student's details. Student ID and date of birth are checked against their enrolment record. */
export default async function JoinDetails({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const proof = await readProof("student");
  if (!proof) redirect("/join");
  const sp = await searchParams;
  return (
    <AuthShell
      eyebrow={proof.email}
      title="Join CareMatch"
      intro="We check your student ID and date of birth against your enrolment, so your course and checks show up straight away."
    >
      <FormMessage error={sp.error} />
      <form action={joinDetails} className="space-y-4">
        <label className={labelClass}>
          Full name
          <input name="name" autoComplete="name" required maxLength={80} defaultValue={sp.name} className={fieldClass} />
        </label>
        <label className={labelClass}>
          Student ID
          <input name="studentId" autoComplete="off" required maxLength={30} defaultValue={sp.sid} className={fieldClass} />
        </label>
        <label className={labelClass}>
          Date of birth
          <input name="dob" type="date" autoComplete="bday" required defaultValue={sp.dob} className={fieldClass} />
        </label>
        <label className={labelClass}>
          Mobile
          <input name="mobile" type="tel" inputMode="tel" autoComplete="tel" required placeholder="0412 345 678" defaultValue={sp.mobile} className={fieldClass} />
        </label>
        <details className="rounded-card border border-line bg-raised p-3 text-sm">
          <summary className="cursor-pointer font-medium">How we use your information</summary>
          <ul className="mt-2 list-disc space-y-1.5 pl-4 text-muted marker:text-faint">
            {workerSummary(privacyFacts()).map((p) => <li key={p}>{p}</li>)}
          </ul>
          <Link href="/privacy" target="_blank" className="mt-2 inline-block font-medium text-accent-ink">Read the full privacy notice</Link>
        </details>
        <label className="flex items-start gap-3 rounded-card border border-line bg-raised p-3 text-sm">
          <input type="checkbox" name="consent" required className="mt-1 size-4 shrink-0" />
          <span>{WORKER_CONSENT_STATEMENT}</span>
        </label>
        <Button size="lg" className="w-full">Join</Button>
      </form>
    </AuthShell>
  );
}
