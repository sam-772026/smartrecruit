import { getSession } from "@/lib/session";
import { IMPORT_TEMPLATES, isTemplateKind } from "@/lib/integrations/import-templates";

export const dynamic = "force-dynamic";

/** A CSV template showing which columns to export for an import. */
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const s = await getSession();
  if (!s || s.kind !== "rto") return new Response("Unauthorised", { status: 401 });
  const { kind } = await params;
  if (!isTemplateKind(kind)) return new Response("Not found", { status: 404 });
  const t = IMPORT_TEMPLATES[kind];
  return new Response("﻿" + t.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${t.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
