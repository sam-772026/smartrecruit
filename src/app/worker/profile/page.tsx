import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { CULTURE_TAGS, LANGUAGES, UNIT_CULTURE } from "@/lib/matching";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, SectionTitle } from "@/components/ui";
import { saveProfile } from "../m3-actions";

export const dynamic = "force-dynamic";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("worker");
  const sp = await searchParams;
  const w = await db.worker.findUnique({ where: { id: s.id } });
  if (!w) redirect("/");
  const fromUnits = new Set(w.unitsCompleted.flatMap((u) => UNIT_CULTURE[u] ?? []));
  return (
    <WorkerSubpage title="Languages and cultural knowledge">
      {sp.saved && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Saved.</p>}
      <Card className="text-sm text-zinc-600">
        Optional. Facilities whose residents speak your languages, or need these practices, will see you a little higher in their list.
        Leaving this blank never stops you being offered a shift.
      </Card>
      <form action={saveProfile} className="space-y-4">
        <Card>
          <SectionTitle>Languages you speak well, besides English</SectionTitle>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {LANGUAGES.map((l) => (
              <label key={l} className="flex items-center gap-2">
                <input type="checkbox" name="languages" value={l} defaultChecked={w.languages.includes(l)} className="size-4 accent-brand-600" />
                {l}
              </label>
            ))}
          </div>
        </Card>
        <Card>
          <SectionTitle>Practices you know well</SectionTitle>
          <p className="mb-2 text-xs text-zinc-500">This is about what you know, from life, work or training. It isn&apos;t a question about your own background.</p>
          <div className="space-y-2 text-sm">
            {Object.entries(CULTURE_TAGS).map(([k, label]) => (
              <label key={k} className="flex items-start gap-2">
                <input type="checkbox" name="culture" value={k} defaultChecked={w.culturalKnowledge.includes(k)} className="mt-0.5 size-4 accent-brand-600" />
                <span>
                  {label}
                  {fromUnits.has(k) && <span className="block text-xs text-emerald-700">Already counted from your completed unit</span>}
                </span>
              </label>
            ))}
          </div>
        </Card>
        <Button className="w-full py-3">Save</Button>
      </form>
    </WorkerSubpage>
  );
}
