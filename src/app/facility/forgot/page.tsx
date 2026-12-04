import Link from "next/link";
import { AuthShell, FormMessage } from "@/components/AuthShell";
import { Button, fieldClass, labelClass } from "@/components/ui";
import { facilityForgot } from "@/app/facility-auth-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reset your password · CareMatch" };

export default async function FacilityForgot({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <AuthShell eyebrow="Facility sign-in" title="Reset your password" intro="We'll email you a link to choose a new one.">
      <FormMessage error={sp.error} ok={sp.ok} />
      {!sp.ok && (
        <form action={facilityForgot} className="space-y-4">
          <label className={labelClass}>
            Work email
            <input name="email" type="email" autoComplete="username" required autoFocus className={fieldClass} />
          </label>
          <Button size="lg" className="w-full">Email me a link</Button>
        </form>
      )}
      <Link href="/facility/login" className="block text-center text-sm font-medium text-accent-ink">Back to sign-in</Link>
    </AuthShell>
  );
}
