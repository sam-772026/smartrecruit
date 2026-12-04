import Link from "next/link";
import { redirect } from "next/navigation";
import { getMember } from "@/lib/member";
import { AuthShell, FormMessage } from "@/components/AuthShell";
import { Button, fieldClass, labelClass } from "@/components/ui";
import { facilitySignIn } from "@/app/facility-auth-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Facility sign-in · CareMatch" };

export default async function FacilityLogin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if ((await getMember())?.kind === "facility") redirect("/facility");
  const sp = await searchParams;
  return (
    <AuthShell
      eyebrow="Care providers"
      title="Facility sign-in"
      intro="Post shifts and book trained, checked care workers."
      footer={<>
        <p>New to CareMatch? <Link href="/facility/register" className="font-medium text-muted underline">Register your facility</Link></p>
        <p>Student or graduate? <Link href="/join" className="font-medium text-muted underline">Sign in here</Link></p>
      </>}
    >
      <FormMessage error={sp.error} ok={sp.ok} />
      <form action={facilitySignIn} className="space-y-4">
        <label className={labelClass}>
          Work email
          <input name="email" type="email" autoComplete="username" required autoFocus defaultValue={sp.email} className={fieldClass} />
        </label>
        <label className={labelClass}>
          Password
          <input name="password" type="password" autoComplete="current-password" required className={fieldClass} />
        </label>
        <Button size="lg" className="w-full">Sign in</Button>
      </form>
      <Link href="/facility/forgot" className="block text-center text-sm font-medium text-accent-ink">Forgot your password?</Link>
    </AuthShell>
  );
}
