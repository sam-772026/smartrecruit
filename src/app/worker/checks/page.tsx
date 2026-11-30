import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS, type CredentialType } from "@/lib/compliance";
import { CHECK_RULES, WORKER_ADDABLE } from "@/lib/integrations/checks";
import { fmtDay } from "@/lib/time";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card } from "@/components/ui";
import { addCheck } from "./actions";

export const dynamic = "force-dynamic";
const field = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base";

export default async function AddCheck({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("worker");
  const sp = await searchParams;
  const type = sp.type as CredentialType;
  if (!WORKER_ADDABLE.includes(type)) redirect("/worker?tab=wallet");
  const rule = CHECK_RULES[type];
  const latest = await db.credential.findFirst({ where: { workerId: s.id, type }, orderBy: { createdAt: "desc" } });
  return (
    <WorkerSubpage title={CREDENTIAL_LABELS[type]}>
      {sp.sent && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Sent for checking. We aim to confirm within one working day and will let you know in Alerts.</p>}
      {sp.error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">{sp.error}</p>}
      {latest?.status === "PENDING" && !sp.sent && <Card className="text-sm">We&apos;re checking the one you sent on {fmtDay(latest.createdAt)}. Sending a new one replaces it.</Card>}
      {latest?.status === "REJECTED" && latest.reviewNote && (
        <Card className="border-amber-200 bg-amber-50 text-sm"><b>We couldn&apos;t confirm your last one.</b> {latest.reviewNote}</Card>
      )}
      <form action={addCheck}>
        <input type="hidden" name="type" value={type} />
        <Card className="space-y-3 text-sm">
          <label className="block font-medium">
            {rule.numberLabel}
            <input name="number" required autoComplete="off" className={field} placeholder={rule.numberHint} />
            {rule.numberHint && <span className="mt-1 block text-xs font-normal text-zinc-500">{rule.numberHint}</span>}
          </label>
          {rule.needsExpiry && (
            <label className="block font-medium">
              Expiry date
              <input type="date" name="expiresAt" required className={field} />
            </label>
          )}
          <label className="flex items-start gap-2">
            <input type="checkbox" name="consent" className="mt-0.5 size-4 accent-brand-600" />
            <span>I agree to CareMatch checking this with {rule.register ? rule.register.name : "the issuing organisation"}.</span>
          </label>
          <Button className="w-full py-3">Send for checking</Button>
          <p className="text-xs text-zinc-500">A person on our team checks every one against the official source. Photo upload of certificates arrives with secure document storage.</p>
        </Card>
      </form>
    </WorkerSubpage>
  );
}
