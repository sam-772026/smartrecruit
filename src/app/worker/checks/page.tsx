import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS, type CredentialType } from "@/lib/compliance";
import { CHECK_RULES, WORKER_ADDABLE } from "@/lib/integrations/checks";
import { fmtDay } from "@/lib/time";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, fieldClass, Notice } from "@/components/ui";
import { addCheck } from "./actions";

export const dynamic = "force-dynamic";
const field = fieldClass;

export default async function AddCheck({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("worker");
  const sp = await searchParams;
  const type = sp.type as CredentialType;
  if (!WORKER_ADDABLE.includes(type)) redirect("/worker?tab=wallet");
  const rule = CHECK_RULES[type];
  const latest = await db.credential.findFirst({ where: { workerId: s.id, type }, orderBy: { createdAt: "desc" } });
  return (
    <WorkerSubpage title={CREDENTIAL_LABELS[type]}>
      {sp.sent && <Notice tone="green">Sent for checking. We aim to confirm within one working day and will let you know in Alerts.</Notice>}
      {sp.error && <Notice tone="red">{sp.error}</Notice>}
      {latest?.status === "PENDING" && !sp.sent && <Card className="text-sm">We&apos;re checking the one you sent on {fmtDay(latest.createdAt)}. Sending a new one replaces it.</Card>}
      {latest?.status === "REJECTED" && latest.reviewNote && (
        <Card className="border-warn/25 bg-warn-soft text-sm"><b>We couldn&apos;t confirm your last one.</b> {latest.reviewNote}</Card>
      )}
      <form action={addCheck}>
        <input type="hidden" name="type" value={type} />
        <Card className="space-y-3 text-sm">
          <label className="block font-medium">
            {rule.numberLabel}
            <input name="number" required autoComplete="off" className={field} placeholder={rule.numberHint} />
            {rule.numberHint && <span className="mt-1 block text-xs font-normal text-muted">{rule.numberHint}</span>}
          </label>
          {rule.needsExpiry && (
            <label className="block font-medium">
              Expiry date
              <input type="date" name="expiresAt" required className={field} />
            </label>
          )}
          <label className="flex items-start gap-2">
            <input type="checkbox" name="consent" className="mt-0.5 size-4" />
            <span>I agree to CareMatch checking this with {rule.register ? rule.register.name : "the issuing organisation"}.</span>
          </label>
          <Button size="lg" className="w-full">Send for checking</Button>
          <p className="text-xs text-muted">A person on our team checks every one against the official source. Photo upload of certificates arrives with secure document storage.</p>
        </Card>
      </form>
    </WorkerSubpage>
  );
}
