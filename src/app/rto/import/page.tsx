import { requireSession } from "@/lib/session";
import { db } from "@/lib/db";
import { RtoShell } from "@/components/RtoShell";
import { Card, SectionTitle, PageHeader } from "@/components/ui";
import { ImportForm } from "./ImportForm";
import { ChecksForm } from "./ChecksForm";
import Link from "next/link";
import { IMPORT_TEMPLATES } from "@/lib/integrations/import-templates";

export const dynamic = "force-dynamic";

export default async function ImportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const checks = (await searchParams).source === "checks";
  const recent = await db.auditEvent.findMany({ where: { OR: [{ action: { startsWith: "import." } }, { action: { startsWith: "checks-import." } }] }, orderBy: { at: "desc" }, take: 8 });
  return (
    <RtoShell>
      <PageHeader title="Import records" subtitle="Add students and check records from your other systems. You see a preview before anything changes." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <SectionTitle>Import records</SectionTitle>
          <div className="flex flex-wrap gap-2 text-sm">
            <Link href="/rto/import" className={`rounded-full px-3 py-1 ${!checks ? "bg-accent text-on-accent" : "bg-surface text-ink hover:bg-line"}`}>Units and placement (VETtrak)</Link>
            <Link href="/rto/import?source=checks" className={`rounded-full px-3 py-1 ${checks ? "bg-accent text-on-accent" : "bg-surface text-ink hover:bg-line"}`}>Checks (in-house system)</Link>
          </div>
          {checks ? <ChecksForm key="checks" /> : <ImportForm key="students" />}
        </div>
        <div className="space-y-4">
          {checks ? (
            <Card className="text-sm text-muted">
              <p className="font-semibold text-ink">How checks are imported</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>First aid, CPR and vaccinations you recorded go straight into the wallet as verified RTO records.</li>
                <li>NDIS screening, police checks, WWCC, AHPRA and visas go to the review queue. Ops confirms each one on the official register, because a clearance can change after you recorded it.</li>
                <li>Manual handling is added as unit HLTWHS005.</li>
                <li>Expired checks, checks already in CareMatch and students not yet imported are skipped. Nothing is ever removed.</li>
              </ul>
              <p className="mt-3">Needs a column saying which check it is, and the student&apos;s VETtrak student ID, email or full name. Reference, issue date and expiry are used when present. Import students from VETtrak first, so each check has someone to belong to.</p>
            </Card>
          ) : (
            <Card className="text-sm text-muted">
              <p className="font-semibold text-ink">What the import does</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>Adds completed units (outcome 20, 51 or 60, or words such as Competent or Credit transfer). Not-yet-competent and continuing results are skipped.</li>
                <li>Raises signed-off placement hours. It never lowers them.</li>
                <li>Records first aid (HLTAID011) and CPR (HLTAID009) you issued, so expiry alerts stop.</li>
                <li>Creates students who aren&apos;t in CareMatch yet. It never deletes anyone.</li>
              </ul>
              <p className="mt-3">Reads VETtrak&apos;s results export (one row per unit) or a student list. Needs a student ID and a name. Dates can be 25/11/2026, 25-Nov-2026 or 2026-11-25.</p>
              <p className="mt-2">If a student already signed up with the same email, the import adds the student ID to their account instead of making a second one.</p>
            </Card>
          )}
          <Card className="text-sm">
            <p className="font-semibold">What to export</p>
            <p className="mt-1 text-muted">
              Download a template to see the columns to include. Your column names don&apos;t have to match: CareMatch recognises common names, and you can pick any column yourself in the preview.
            </p>
            <ul className="mt-2 space-y-1">
              {(checks ? (["checks"] as const) : (["vettrak-results", "student-list"] as const)).map((k) => (
                <li key={k}><a href={`/api/rto/import-template/${k}`} className="font-medium text-accent-ink underline">{IMPORT_TEMPLATES[k].title}</a></li>
              ))}
            </ul>
          </Card>
          {recent.length > 0 && (
            <Card className="text-sm">
              <p className="font-semibold">Recent imports</p>
              <ul className="mt-2 space-y-1 text-xs text-muted">
                {recent.map((e) => {
                  const d = e.detail as { studentId?: string | null; name?: string | null } | null;
                  return <li key={e.id}>{e.at.toLocaleDateString("en-AU")}: {e.action === "import.created" ? "added" : e.action === "import.updated" ? "updated" : e.action === "checks-import.pending" ? "check sent to ops for" : "check added for"} {d?.name ?? d?.studentId ?? ""}</li>;
                })}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </RtoShell>
  );
}
