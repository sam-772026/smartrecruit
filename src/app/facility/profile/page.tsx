import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { CULTURE_TAGS, LANGUAGES } from "@/lib/matching";
import { Button, Card, SectionTitle, Notice, PageHeader } from "@/components/ui";
import { saveFacilityProfile } from "../../actions";

export const dynamic = "force-dynamic";

export default async function FacilityProfile({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("facility");
  const sp = await searchParams;
  const f = (await db.facility.findUnique({ where: { id: s.id } }))!;
  return (
    <form action={saveFacilityProfile} className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Residents" subtitle="Languages and practices that help us rank workers for you." />
      {sp.saved && <Notice tone="green">Saved. Shortlists now take this into account.</Notice>}
      <Card className="text-sm text-muted">
        Tell us about the people you care for. Workers who speak their languages or know their customs move up your shortlists.
        This only ever adds to a worker&apos;s score; nobody is left out because of it. To ask for a language on one shift, set it when you post the shift.
      </Card>
      <Card>
        <SectionTitle>Languages many of your residents or clients speak</SectionTitle>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {LANGUAGES.map((l) => (
            <label key={l} className="flex items-center gap-2">
              <input type="checkbox" name="languages" value={l} defaultChecked={f.residentLanguages.includes(l)} className="size-4" />
              {l}
            </label>
          ))}
        </div>
      </Card>
      <Card>
        <SectionTitle>Cultural and faith practices they often need</SectionTitle>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          {Object.entries(CULTURE_TAGS).map(([k, label]) => (
            <label key={k} className="flex items-start gap-2">
              <input type="checkbox" name="culture" value={k} defaultChecked={f.culturalNeeds.includes(k)} className="mt-0.5 size-4" />
              {label}
            </label>
          ))}
        </div>
      </Card>
      <Button>Save</Button>
    </form>
  );
}
