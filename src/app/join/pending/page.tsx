import Link from "next/link";
import { privacyFacts } from "@/lib/privacy";
import { AuthShell } from "@/components/AuthShell";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Almost there · CareMatch" };

export default async function JoinPending({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { declined } = await searchParams;
  const contact = privacyFacts().contact;
  if (declined) {
    return (
      <AuthShell title="We couldn't confirm your enrolment">
        <Card className="text-sm text-muted">
          Our team couldn&apos;t match your sign-up to a student record. If you think that&apos;s a mistake, {contact ? <>email <a href={`mailto:${contact}`} className="font-medium text-accent-ink underline">{contact}</a></> : "ask at your campus reception"} and we&apos;ll sort it out.
        </Card>
        <Link href="/" className="block text-center text-sm font-medium text-accent-ink">Back to the start</Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Thanks, we're checking your details">
      <Card className="space-y-2 text-sm text-muted">
        <p>We couldn&apos;t match you to your enrolment on our own, so someone from our team will check and let you in. This is usually within one working day.</p>
        <p>We&apos;ll email you when you&apos;re in. Then come back here and sign in with the same email.</p>
      </Card>
      <Link href="/" className="block text-center text-sm font-medium text-accent-ink">Back to the start</Link>
    </AuthShell>
  );
}
