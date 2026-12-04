import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readProof } from "@/lib/codes";
import { maskEmail } from "@/lib/member-auth";
import { MIN_PASSWORD } from "@/lib/staff-auth";
import { SETTING_LABELS } from "@/lib/compliance";
import { AuthShell, CodeForm, FormMessage } from "@/components/AuthShell";
import { Button, fieldClass, labelClass } from "@/components/ui";
import { facilityRegister, facilityRegisterSendCode, facilityRegisterVerify } from "@/app/facility-auth-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Register your facility · CareMatch" };

/** Three steps: work email, the code we email, then the facility's details and a password. */
export default async function FacilityRegister({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const footer = <p>Already registered? <Link href="/facility/login" className="font-medium text-muted underline">Sign in</Link></p>;

  if (sp.step === "code") {
    const row = sp.c ? await db.loginCode.findUnique({ where: { id: sp.c }, select: { id: true, purpose: true, destination: true } }) : null;
    if (!row || row.purpose !== "facility") redirect("/facility/register");
    return (
      <AuthShell eyebrow="Register your facility" title="Check your email" footer={footer}>
        <FormMessage error={sp.error} />
        <CodeForm action={facilityRegisterVerify} hidden={{ c: row.id }} email={maskEmail(row.destination)} demoCode={sp.d} restartHref="/facility/register" />
      </AuthShell>
    );
  }

  if (sp.step === "details") {
    const proof = await readProof("facility");
    if (!proof) redirect("/facility/register");
    return (
      <AuthShell eyebrow={proof.email} title="About your facility" intro="Our team checks each new facility, usually within one working day. You can sign in and set up straight away, and post shifts once you're approved." footer={footer}>
        <FormMessage error={sp.error} />
        <form action={facilityRegister} className="space-y-4">
          <label className={labelClass}>
            Facility or organisation name
            <input name="org" autoComplete="organization" required maxLength={120} defaultValue={sp.org} className={fieldClass} />
          </label>
          <label className={labelClass}>
            Kind of care
            <select name="setting" required defaultValue={sp.setting ?? ""} className={fieldClass}>
              <option value="" disabled>Choose one</option>
              {Object.entries(SETTING_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            Suburb or postcode
            <input name="suburb" required maxLength={80} defaultValue={sp.suburb} className={fieldClass} />
            <span className="mt-1 block text-xs font-normal text-muted">Used to find workers who live nearby.</span>
          </label>
          <label className={labelClass}>
            ABN <span className="font-normal text-muted">(optional)</span>
            <input name="abn" inputMode="numeric" maxLength={20} defaultValue={sp.abn} className={fieldClass} />
          </label>
          <label className={labelClass}>
            Your name
            <input name="name" autoComplete="name" required maxLength={80} defaultValue={sp.name} className={fieldClass} />
          </label>
          <label className={labelClass}>
            Your mobile
            <input name="mobile" type="tel" inputMode="tel" autoComplete="tel" required placeholder="0412 345 678" defaultValue={sp.mobile} className={fieldClass} />
          </label>
          <input type="email" name="username" value={proof.email} autoComplete="username" readOnly hidden />
          <label className={labelClass}>
            Choose a password
            <input name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} className={fieldClass} />
            <span className="mt-1 block text-xs font-normal text-muted">At least {MIN_PASSWORD} characters.</span>
          </label>
          <label className={labelClass}>
            Type it again
            <input name="repeat" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} className={fieldClass} />
          </label>
          <Button size="lg" className="w-full">Register</Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell eyebrow="Care providers" title="Register your facility" intro="Book workers trained and checked by us. Start with your work email; we'll send a code to confirm it." footer={footer}>
      <FormMessage error={sp.error} />
      <form action={facilityRegisterSendCode} className="space-y-4">
        <label className={labelClass}>
          Work email
          <input name="email" type="email" autoComplete="email" required autoFocus defaultValue={sp.email} className={fieldClass} />
        </label>
        <Button size="lg" className="w-full">Send me a code</Button>
      </form>
    </AuthShell>
  );
}
