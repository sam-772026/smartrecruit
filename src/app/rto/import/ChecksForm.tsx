"use client";
import { useActionState, useState } from "react";
import { Button, Card, Pill } from "@/components/ui";
import { SAMPLE_CHECKS_CSV } from "@/lib/integrations/sample-import";
import { checksAction, type ChecksState } from "./actions";

const ACTION = {
  "add-verified": ["green", "Add as verified"],
  "add-pending": ["blue", "Add, ops confirms"],
  "add-unit": ["green", "Add unit HLTWHS005"],
  "have-it": ["grey", "Already have it"],
  expired: ["amber", "Expired, skipped"],
  "no-student": ["red", "Student not found"],
} as const;
const field = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";

export function ChecksForm() {
  const [state, action, pending] = useActionState<ChecksState, FormData>(checksAction, { step: "idle" });
  const [text, setText] = useState("");

  if (state.step === "done") {
    return (
      <Card className="border-emerald-200 bg-emerald-50 text-sm">
        <p className="font-semibold">Checks imported</p>
        <p className="mt-1">
          {state.verified} added as verified RTO records, {state.toOps} sent to the review queue to confirm on the official register
          {state.units ? `, ${state.units} manual handling ${state.units === 1 ? "unit" : "units"} added` : ""}. {state.skipped} skipped.
        </p>
        <a href="/rto/import?source=checks" className="mt-3 inline-block font-medium text-brand-700 underline">Import another file</a>
      </Card>
    );
  }

  if (state.step === "preview") {
    const changes = state.rows.filter((r) => r.action.startsWith("add")).length;
    return (
      <div className="space-y-4">
        <Card>
          <p className="text-sm text-zinc-600">Read {state.rows.length} checks. <strong>{changes}</strong> will be added. Nothing has been saved yet.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500"><tr><th className="py-1 pr-3">Student</th><th className="pr-3">Check</th><th className="pr-3">Reference</th><th className="pr-3">Expiry</th><th>What happens</th></tr></thead>
              <tbody>
                {state.rows.map((r) => (
                  <tr key={r.line} className="border-t border-zinc-100 align-top">
                    <td className="py-2 pr-3"><div className="font-medium">{r.name || "Unknown"}</div><div className="text-xs text-zinc-500">{r.studentId}</div></td>
                    <td className="pr-3 pt-2">{r.check}</td>
                    <td className="pr-3 pt-2 font-mono text-xs">{r.number ?? ""}</td>
                    <td className="pr-3 pt-2 text-xs">{r.expiresAt ?? "None"}</td>
                    <td className="pt-2"><Pill tone={ACTION[r.action][0]}>{ACTION[r.action][1]}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        {(state.errors.length > 0 || state.untracked.length > 0) && (
          <Card className="border-amber-200 bg-amber-50 text-sm">
            <p className="font-semibold">Not imported</p>
            <ul className="mt-1 list-disc pl-5">
              {state.untracked.map((u) => <li key={u.name}>{u.name}: {u.rows} {u.rows === 1 ? "row" : "rows"}. CareMatch doesn&apos;t track this yet.</li>)}
              {state.errors.map((e, i) => <li key={i}>Line {e.line}: {e.message}</li>)}
            </ul>
          </Card>
        )}
        <form action={action} className="flex gap-2">
          <input type="hidden" name="text" value={state.text} />
          <input type="hidden" name="intent" value="apply" />
          <Button disabled={pending || changes === 0}>{pending ? "Adding…" : `Add ${changes} ${changes === 1 ? "check" : "checks"}`}</Button>
          <a href="/rto/import?source=checks" className="rounded-lg px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100">Start again</a>
        </form>
      </div>
    );
  }

  return (
    <Card>
      <form action={action} className="space-y-3 text-sm">
        {state.error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">{state.error}</p>}
        <label className="block">
          <span className="font-medium">CSV export from your in-house records system</span>
          <input type="file" name="file" accept=".csv,text/csv" className={field} />
        </label>
        <label className="block">
          <span className="font-medium">Or paste the rows</span>
          <textarea name="text" rows={8} value={text} onChange={(e) => setText(e.target.value)} className={`${field} font-mono text-xs`} placeholder="Student ID,Student,Check,Reference,Issued,Expiry" />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending}>{pending ? "Reading…" : "Preview checks"}</Button>
          <Button type="button" variant="secondary" onClick={() => setText(SAMPLE_CHECKS_CSV)}>Try the sample file</Button>
        </div>
      </form>
    </Card>
  );
}
