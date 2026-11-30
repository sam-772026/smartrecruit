import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { CULTURE_TAGS, LANGUAGES, UNIT_CULTURE } from "@/lib/matching";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, SectionTitle, Notice } from "@/components/ui";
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
      {sp.saved && <Notice tone="green">Saved.</Notice>}
      <Card className="text-sm text-muted">
        Optional. Facilities whose residents speak your languages, or need these practices, will see you a little higher in their list.
        Leaving this blank never stops you being offered a shift.
      </Card>
      <form action={saveProfile} className="space-y-4">
        <Card>
          <SectionTitle>Languages you speak well, besides English</SectionTitle>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {LANGUAGES.map((l) => (
              <label key={l} className="flex items-center gap-2">
                <input type="checkbox" name="languages" value={l} defaultChecked={w.languages.includes(l)} className="size-4" />
                {l}
              </label>
            ))}
          </div>
        </Card>
        <Card>
          <SectionTitle>Practices you know well</SectionTitle>
          <p className="mb-2 text-xs text-muted">This is about what you know, from life, work or training. It isn&apos;t a question about your own background.</p>
          <div className="space-y-2 text-sm">
            {Object.entries(CULTURE_TAGS).map(([k, label]) => (
              <label key={k} className="flex items-start gap-2">
                <input type="checkbox" name="culture" value={k} defaultChecked={w.culturalKnowledge.includes(k)} className="mt-0.5 size-4" />
                <span>
                  {label}
                  {fromUnits.has(k) && <span className="block text-xs text-ok">Already counted from your completed unit</span>}
                </span>
              </label>
            ))}
          </div>
        </Card>
        <Button size="lg" className="w-full">Save</Button>
      </form>
    </WorkerSubpage>
  );
}
