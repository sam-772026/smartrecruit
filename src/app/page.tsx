import { db } from "@/lib/db";
import { signIn } from "./actions";
import { SETTING_LABELS } from "@/lib/compliance";

export const dynamic = "force-dynamic";

const STAGE_LABEL: Record<string, string> = {
  ENROLLED: "Enrolled",
  PLACEMENT: "On placement",
  JOB_READY: "Job ready",
  ACTIVE: "Active",
  EMPLOYED: "Employed",
};

export default async function Home() {
  const [workers, facilities] = await Promise.all([
    db.worker.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, stage: true, visaType: true } }),
    db.facility.findMany({ orderBy: { name: "asc" } }),
  ]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <div className="mb-8">
        <p className="text-sm font-semibold text-brand-600">Pilot demo · Western Sydney</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">CareMatch</h1>
        <p className="mt-2 max-w-2xl text-zinc-600">Trained by us, verified once, ready for every shift. Pick who you want to be. All people and organisations here are fictional sample data.</p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="rounded-xl border border-black/5 bg-white p-5 shadow-sm">
          <h2 className="font-semibold">Worker app</h2>
          <p className="mb-4 text-sm text-zinc-600">Mobile web app. Best viewed on a phone.</p>
          <ul className="space-y-1">
            {workers.map((w) => (
              <li key={w.id}>
                <form action={signIn}>
                  <input type="hidden" name="kind" value="worker" />
                  <input type="hidden" name="id" value={w.id} />
                  <button className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-brand-50">
                    <span>{w.name}</span>
                    <span className="text-xs text-zinc-500">
                      {STAGE_LABEL[w.stage]}
                      {w.visaType === "STUDENT" ? " · student visa" : ""}
                    </span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-black/5 bg-white p-5 shadow-sm">
          <h2 className="font-semibold">Facility portal</h2>
          <p className="mb-4 text-sm text-zinc-600">Post shifts, see a compliant shortlist, book.</p>
          <ul className="space-y-1">
            {facilities.map((f) => (
              <li key={f.id}>
                <form action={signIn}>
                  <input type="hidden" name="kind" value="facility" />
                  <input type="hidden" name="id" value={f.id} />
                  <button className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-brand-50">
                    <span>{f.name}</span>
                    <span className="text-xs text-zinc-500">{SETTING_LABELS[f.setting]}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-black/5 bg-white p-5 shadow-sm">
          <h2 className="font-semibold">RTO console</h2>
          <p className="mb-4 text-sm text-zinc-600">Cohort pipeline and readiness for every student.</p>
          <form action={signIn}>
            <input type="hidden" name="kind" value="rto" />
            <input type="hidden" name="id" value="rto" />
            <button className="w-full rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">Open as RTO admin</button>
          </form>
        
          <h2 className="mt-6 font-semibold">CareMatch ops</h2>
          <p className="mb-4 text-sm text-zinc-600">Verify checks and review flagged interviews.</p>
          <form action={signIn}>
            <input type="hidden" name="kind" value="ops" />
            <input type="hidden" name="id" value="K. Morgan" />
            <button className="w-full rounded-lg bg-white px-3 py-2 text-sm font-semibold text-ink ring-1 ring-inset ring-zinc-300 hover:bg-zinc-50">Open the review queue</button>
          </form>
        </section>
      </div>
    </main>
  );
}
