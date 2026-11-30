import { getSession } from "@/lib/session";
import { asPeriod, loadOutcomes } from "@/lib/outcomes-store";
import { outcomesCsv } from "@/lib/outcomes";
import { audit } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s || s.kind !== "rto") return new Response("Unauthorised", { status: 401 });
  const period = asPeriod(new URL(req.url).searchParams.get("period"));
  const o = await loadOutcomes(period);
  await audit(`rto:${s.id}`, "outcomes.exported", "outcomes", { period });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(outcomesCsv(o), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="carematch-outcomes-${period}d-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
