import Link from "next/link";
import { findUserByLinkToken } from "@/lib/facility-accounts";
import { MIN_PASSWORD } from "@/lib/staff-auth";
import { AuthShell, FormMessage } from "@/components/AuthShell";
import { Button, fieldClass, labelClass } from "@/components/ui";
import { facilitySetPassword } from "@/app/facility-auth-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Choose your password · CareMatch" };

/** From an invite (first password) or a reset email. The link works once. */
export default async function FacilityPassword({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { token } = await params;
  const sp = await searchParams;
  const u = await findUserByLinkToken(token);
  if (!u) {
    return (
      <AuthShell title="This link has expired">
        <p className="text-sm text-muted">Links to set a password work once, for a limited time. Ask for a new one below, or ask whoever invited you to send another.</p>
        <Link href="/facility/forgot" className="block text-center text-sm font-medium text-accent-ink">Email me a new link</Link>
      </AuthShell>
    );
  }
  const first = !u.passwordHash;
  return (
    <AuthShell eyebrow={u.facility.name} title={first ? `Welcome, ${u.name.split(" ")[0]}` : "Choose a new password"} intro={first ? "Choose a password to finish setting up your account. You'll sign in with it and your email." : undefined}>
      <FormMessage error={sp.error} />
      <form action={facilitySetPassword} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <input type="email" name="username" value={u.email} autoComplete="username" readOnly hidden />
        <label className={labelClass}>
          New password
          <input name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} autoFocus className={fieldClass} />
          <span className="mt-1 block text-xs font-normal text-muted">At least {MIN_PASSWORD} characters. A short sentence is easy to remember.</span>
        </label>
        <label className={labelClass}>
          Type it again
          <input name="repeat" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} className={fieldClass} />
        </label>
        <Button size="lg" className="w-full">{first ? "Set password and sign in" : "Save and sign in"}</Button>
      </form>
    </AuthShell>
  );
}
