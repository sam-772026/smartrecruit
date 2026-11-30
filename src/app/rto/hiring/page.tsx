import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { fmtDay } from "@/lib/time";
import { RtoShell } from "@/components/RtoShell";
import { Button, Card, Pill } from "@/components/ui";
import { createRole } from "./actions";

export const dynamic = "force-dynamic";

export default async function HiringPage() {
  await requireSession("rto");
  const roles = await db.hiringRole.findMany({ orderBy: { createdAt: "desc" }, include: { candidates: { select: { status: true } } } });

  return (
    <RtoShell>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Staff hiring</h1>
          <p className="text-sm text-muted">AI interviews for your own job openings. Shortlisted candidates answer your questions from a private link; you see ranked results before calling them in.</p>
        </div>
        <form action={createRole}>
          <Button>New role from office admin template</Button>
        </form>
      </div>
      {roles.length === 0 ? (
        <Card className="text-sm text-muted">No roles yet. Start from the office administrator template and edit the questions to suit.</Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {roles.map((r) => {
            const done = r.candidates.filter((c) => c.status === "SCORED" || c.status === "NEEDS_HUMAN").length;
            const waiting = r.candidates.filter((c) => c.status === "INVITED" || c.status === "STARTED").length;
            return (
              <Link key={r.id} href={`/rto/hiring/${r.id}`}>
                <Card className="transition-colors hover:border-line-strong hover:bg-surface">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{r.title}</p>
                    <Pill tone={r.status === "OPEN" ? "green" : "grey"}>{r.status === "OPEN" ? "Taking interviews" : "Closed"}</Pill>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {done} completed · {waiting} waiting · {(r.questions as unknown[]).length} questions
                  </p>
                  <p className="mt-1 text-xs text-muted">Created {fmtDay(r.createdAt)}</p>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </RtoShell>
  );
}
