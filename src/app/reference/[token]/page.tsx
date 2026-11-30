import { findByToken } from "@/lib/reference-store";
import { RATING_LABELS, SCALE, linkState, type RatingKey } from "@/lib/references";
import { Button, Card } from "@/components/ui";
import { declineReference, submitReference } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Placement reference · CareMatch", robots: { index: false } };

export default async function ReferenceForm({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { token } = await params;
  const sp = await searchParams;
  if (token === "done") {
    return (
      <Shell>
        <Card>
          <h1 className="text-lg font-semibold">{sp.declined ? "Thanks for letting us know" : "Thank you"}</h1>
          <p className="mt-1 text-sm text-zinc-600">{sp.declined ? "We've told the RTO you can't give a reference." : "Your reference has been sent to the RTO. You can close this page."}</p>
        </Card>
      </Shell>
    );
  }
  const ref = await findByToken(token);
  const state = ref ? linkState(ref, new Date()) : "expired";
  if (!ref || state !== "open") {
    return (
      <Shell>
        <Card>
          <h1 className="text-lg font-semibold">This link no longer works</h1>
          <p className="mt-1 text-sm text-zinc-600">It may have been used already or expired. Please contact the RTO if you still want to give a reference.</p>
        </Card>
      </Shell>
    );
  }
  const first = ref.worker.name.split(" ")[0];
  return (
    <Shell>
      <Card>
        <p className="text-xs font-semibold uppercase text-brand-600">Placement reference</p>
        <h1 className="text-lg font-semibold">{ref.worker.name}</h1>
        <p className="text-sm text-zinc-600">
          {ref.placementHours} hour placement at {ref.facilityName}. Requested from {ref.supervisorName}. About 2 minutes.
        </p>
      </Card>
      {sp.error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">{sp.error}</p>}
      <form action={submitReference} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <Card className="space-y-4">
          {(Object.keys(RATING_LABELS) as RatingKey[]).map((k) => (
            <fieldset key={k}>
              <legend className="text-sm font-medium">{RATING_LABELS[k]}</legend>
              <div className="mt-1 grid grid-cols-4 gap-1">
                {[1, 2, 3, 4].map((n) => (
                  <label key={n} className="flex cursor-pointer items-center justify-center rounded-lg border border-zinc-300 px-1 py-2 text-xs has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:checked]:font-semibold">
                    <input type="radio" name={k} value={n} required className="sr-only" />
                    {SCALE[n]}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <fieldset>
            <legend className="text-sm font-medium">Would you hire {first} if you had a vacancy?</legend>
            <div className="mt-1 grid grid-cols-3 gap-1">
              {(["YES", "UNSURE", "NO"] as const).map((v) => (
                <label key={v} className="flex cursor-pointer items-center justify-center rounded-lg border border-zinc-300 px-1 py-2 text-xs has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:checked]:font-semibold">
                  <input type="radio" name="wouldRehire" value={v} required className="sr-only" />
                  {{ YES: "Yes", UNSURE: "Not sure", NO: "No" }[v]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-medium">
            Anything a future employer should know? (optional)
            <textarea name="comment" maxLength={1000} rows={3} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-normal" />
          </label>
          <label className="block text-sm font-medium">
            Your role
            <input name="supervisorRole" required placeholder="e.g. Clinical nurse educator" className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-normal" />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="confirm" className="mt-0.5 size-4 accent-brand-600" />
            <span>I supervised {first} on this placement. {first} has agreed this reference is shared with facilities they&apos;re matched with.</span>
          </label>
          <Button className="w-full py-3">Send reference</Button>
        </Card>
      </form>
      <form action={declineReference} className="text-center">
        <input type="hidden" name="token" value={token} />
        <button className="text-xs text-zinc-500 underline">I can&apos;t give a reference for this student</button>
      </form>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-lg space-y-4 p-4 py-8">{children}</div>;
}
