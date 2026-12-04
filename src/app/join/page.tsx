import Link from "next/link";
import { redirect } from "next/navigation";
import { getMember } from "@/lib/member";
import { privacyFacts } from "@/lib/privacy";
import { AuthShell, FormMessage } from "@/components/AuthShell";
import { Button, fieldClass, labelClass } from "@/components/ui";
import { joinSendCode } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in or join · CareMatch" };

/** Students and graduates: one page to sign in or sign up. They get a code by email each time. */
export default async function Join({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if ((await getMember())?.kind === "worker") redirect("/worker");
  const sp = await searchParams;
  return (
    <AuthShell
      eyebrow={`Students and graduates of ${privacyFacts().org}`}
      title="Sign in or join"
      intro="Enter your email and we'll send you a code. There's no password to remember. New here? Use the email you gave us when you enrolled."
      footer={<>
        <p>Work at a care provider? <Link href="/facility/login" className="font-medium text-muted underline">Facility sign-in</Link></p>
        <p>RTO staff? <Link href="/login" className="font-medium text-muted underline">Staff sign-in</Link></p>
      </>}
    >
      <FormMessage error={sp.error} />
      <form action={joinSendCode} className="space-y-4">
        <label className={labelClass}>
          Email
          <input name="email" type="email" autoComplete="email" required autoFocus defaultValue={sp.email} className={fieldClass} />
        </label>
        <Button size="lg" className="w-full">Send me a code</Button>
      </form>
    </AuthShell>
  );
}
