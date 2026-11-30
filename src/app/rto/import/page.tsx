import { requireSession } from "@/lib/session";
import { db } from "@/lib/db";
import { RtoShell } from "@/components/RtoShell";
import { Card, SectionTitle } from "@/components/ui";
import { ImportForm } from "./ImportForm";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  await requireSession("rto");
  const recent = await db.auditEvent.findMany({ where: { action: { startsWith: "import." } }, orderBy: { at: "desc" }, take: 8 });
  return (
    <RtoShell>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <SectionTitle>Import student records</SectionTitle>
          <ImportForm />
        </div>
        <div className="space-y-4">
          <Card className="text-sm text-zinc-600">
            <p className="font-semibold text-zinc-900">What the import does</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Adds completed units (outcome 20, 51 or 60). Not-yet-competent and continuing results are skipped.</li>
              <li>Raises signed-off placement hours. It never lowers them.</li>
              <li>Records first aid (HLTAID011) and CPR (HLTAID009) you issued, so expiry alerts stop.</li>
              <li>Creates students who aren&apos;t in CareMatch yet. It never deletes anyone.</li>
            </ul>
            <p className="mt-3">Works with a student list (units separated by ;) or a results list (one row per unit). Dates can be 25/11/2026 or 2026-11-25.</p>
            <p className="mt-3">A direct connection to aXcelerate, VETtrak or Wisenet can replace this once we know which system you use.</p>
          </Card>
          {recent.length > 0 && (
            <Card className="text-sm">
              <p className="font-semibold">Recent imports</p>
              <ul className="mt-2 space-y-1 text-xs text-zinc-600">
                {recent.map((e) => {
                  const d = e.detail as { studentId?: string } | null;
                  return <li key={e.id}>{e.at.toLocaleDateString("en-AU")}: {e.action === "import.created" ? "added" : "updated"} {d?.studentId}</li>;
                })}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </RtoShell>
  );
}
