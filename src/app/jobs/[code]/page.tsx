import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { privacyFacts } from "@/lib/privacy";
import { maskEmail } from "@/lib/member-auth";
import { CANDIDATE_CONSENT_STATEMENT, candidateSummary } from "@/content/privacy";
import { AuthShell, CodeForm, FormMessage } from "@/components/AuthShell";
import { Button, Card, fieldClass, labelClass } from "@/components/ui";
import { jobsStart, jobsVerify } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Apply · CareMatch" };

/** A role's public sign-up link: a 30-second sign-up, then the interview questions. */
export default async function JobSignup({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { code } = await params;
  const sp = await searchParams;
  const role = /^[a-z0-9]{6,20}$/.test(code) ? await db.hiringRole.findUnique({ where: { shareCode: code } }) : null;
  if (!role || role.status !== "OPEN") {
    return (
      <AuthShell title="This job isn't taking applications">
        <p className="text-sm text-muted">The link may have changed, or the role has closed. Thanks for your interest.</p>
      </AuthShell>
    );
  }
  const eyebrow = `Apply · ${role.title}`;
  const share = { share: code };

  if (sp.done) {
    return (
      <AuthShell eyebrow={eyebrow} title="Your answers are already in">
        <p className="text-sm text-muted">Thanks! There&apos;s nothing more to do. Our hiring team will be in touch. Questions? Email <a href={`mailto:${role.contactEmail}`} className="font-medium text-accent-ink underline">{role.contactEmail}</a>.</p>
      </AuthShell>
    );
  }

  if (sp.step === "code") {
    const row = sp.c ? await db.loginCode.findUnique({ where: { id: sp.c }, select: { id: true, purpose: true, destination: true } }) : null;
    if (!row || row.purpose !== `candidate:${role.id}`) redirect(`/jobs/${code}`);
    return (
      <AuthShell eyebrow={eyebrow} title="Check your email">
        <FormMessage error={sp.error} />
        <CodeForm action={jobsVerify} hidden={{ ...share, c: row.id }} email={maskEmail(row.destination)} demoCode={sp.d} restartHref={`/jobs/${code}`} />
      </AuthShell>
    );
  }

  if (sp.mode === "continue") {
    return (
      <AuthShell eyebrow={eyebrow} title="Continue your application" intro="Enter the email you applied with and we'll send you a code.">
        <FormMessage error={sp.error} />
        <form action={jobsStart} className="space-y-4">
          <input type="hidden" name="share" value={code} />
          <input type="hidden" name="mode" value="continue" />
          <label className={labelClass}>
            Email
            <input name="email" type="email" autoComplete="email" required autoFocus defaultValue={sp.email} className={fieldClass} />
          </label>
          <Button size="lg" className="w-full">Send me a code</Button>
        </form>
        <Link href={`/jobs/${code}`} className="block text-center text-sm font-medium text-accent-ink">Start a new application instead</Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell eyebrow={eyebrow} title={role.title} intro={<p className="whitespace-pre-wrap">{role.intro}</p>}>
      <FormMessage error={sp.error} />
      <form action={jobsStart} className="space-y-4">
        <input type="hidden" name="share" value={code} />
        <label className={labelClass}>
          Full name
          <input name="name" autoComplete="name" required maxLength={120} defaultValue={sp.name} className={fieldClass} />
        </label>
        <label className={labelClass}>
          Email
          <input name="email" type="email" autoComplete="email" required defaultValue={sp.email} className={fieldClass} />
        </label>
        <label className={labelClass}>
          Mobile
          <input name="mobile" type="tel" inputMode="tel" autoComplete="tel" required placeholder="0412 345 678" defaultValue={sp.mobile} className={fieldClass} />
        </label>
        <Card className="space-y-2 text-sm text-muted">
          <p className="font-semibold text-ink">How your answers are used</p>
          <ul className="list-disc space-y-1 pl-4 marker:text-faint">
            {candidateSummary(privacyFacts(), role.retainDays).map((p) => <li key={p}>{p}</li>)}
          </ul>
          <Link href="/privacy" target="_blank" className="inline-block font-medium text-accent-ink">Read the full privacy notice</Link>
        </Card>
        <label className="flex items-start gap-3 rounded-card border border-line bg-raised p-3 text-sm">
          <input type="checkbox" name="consent" required className="mt-1 size-4 shrink-0" />
          <span>{CANDIDATE_CONSENT_STATEMENT}</span>
        </label>
        <Button size="lg" className="w-full">Continue</Button>
        <p className="text-center text-xs text-muted">Next, we email you a code to confirm it&apos;s you. Then you&apos;ll see the questions.</p>
      </form>
      <Link href={`/jobs/${code}?mode=continue`} className="block text-center text-sm font-medium text-accent-ink">Already started? Continue your application</Link>
    </AuthShell>
  );
}
