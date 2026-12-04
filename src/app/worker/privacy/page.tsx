import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { privacyFacts } from "@/lib/privacy";
import { WORKER_CONSENT_STATEMENT, needsPrivacyConsent, workerSummary } from "@/content/privacy";
import { fmtDay } from "@/lib/time";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, Notice } from "@/components/ui";
import { agreePrivacy } from "./actions";
import { signOut } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your privacy · CareMatch" };

/** Sign-up step: the short privacy notice and a required tick box. Also where a worker reads it again later. */
export default async function WorkerPrivacy({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  if (!s || s.kind !== "worker") redirect("/");
  const sp = await searchParams;
  const w = await db.worker.findUnique({ where: { id: s.id }, select: { name: true, privacyConsentAt: true, privacyConsentVersion: true } });
  if (!w) redirect("/");
  const facts = privacyFacts();
  const needed = needsPrivacyConsent(w, facts);
  const points = workerSummary(facts);

  const summary = (
    <Card className="space-y-3 text-sm">
      <ul className="list-disc space-y-2 pl-4 text-muted marker:text-faint">
        {points.map((p) => <li key={p}>{p}</li>)}
      </ul>
      <Link href="/privacy" className="inline-block font-medium text-accent-ink">Read the full privacy notice</Link>
    </Card>
  );

  if (!needed) {
    return (
      <WorkerSubpage title="Your privacy" back={{ href: "/worker?tab=me", label: "Me" }}>
        <Notice tone="green">You agreed to this notice on {fmtDay(w.privacyConsentAt!)}.</Notice>
        {summary}
      </WorkerSubpage>
    );
  }

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pb-safe pt-8">
      <div>
        <p className="text-[13px] font-medium text-accent-ink">Welcome to CareMatch</p>
        <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-tight">Before you start, {w.name.split(" ")[0]}</h1>
        <p className="mt-2 text-sm text-muted">
          {w.privacyConsentAt
            ? "We've changed how we handle your information, so please read this and agree again."
            : "Here is how we use your information. It takes about a minute to read."}
        </p>
      </div>
      {summary}
      {sp.error && <Notice tone="red">Please tick the box to continue.</Notice>}
      <form action={agreePrivacy} className="space-y-3">
        <label className="flex items-start gap-3 rounded-card border border-line bg-raised p-3 text-sm">
          <input type="checkbox" name="consent" required className="mt-1 size-4 shrink-0" />
          <span>{WORKER_CONSENT_STATEMENT}</span>
        </label>
        <Button size="lg" className="w-full">Agree and continue</Button>
      </form>
      <form action={signOut} className="text-center">
        <button className="text-sm text-muted hover:text-ink">Not now</button>
      </form>
      <p className="text-center text-xs text-faint">You can still study with us if you don&apos;t agree; we just can&apos;t match you to shifts through CareMatch.</p>
    </main>
  );
}
