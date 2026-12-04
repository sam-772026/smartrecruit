"use client";
import { useActionState, useState } from "react";
import { Button, Card, Notice, Pill, fieldClass, textareaClass } from "@/components/ui";
import { SAMPLE_CHECKS_CSV } from "@/lib/integrations/sample-import";
import { CHECK_FIELDS } from "@/lib/integrations/checks-import";
import { checksAction, type ChecksState } from "./actions";
import { ColumnPicker, ProblemList, useRemembered } from "./ImportParts";

const ACTION = {
  "add-verified": ["green", "Add as verified"],
  "add-pending": ["blue", "Add, ops confirms"],
  "add-unit": ["green", "Add unit HLTWHS005"],
  "have-it": ["grey", "Already have it"],
  expired: ["amber", "Expired, skipped"],
  "no-student": ["red", "Student not found"],
} as const;
const field = fieldClass;

export function ChecksForm() {
  const [state, action, pending] = useActionState<ChecksState, FormData>(checksAction, { step: "idle" });
  const [text, setText] = useState("");
  const remembered = useRemembered("checks");

  if (state.step === "done") {
    return (
      <Card className="border-ok/25 bg-ok-soft text-sm">
        <p className="font-semibold">Checks imported</p>
        <p className="mt-1">
          {state.verified} added as verified RTO records, {state.toOps} sent to the review queue to confirm on the official register
          {state.units ? `, ${state.units} manual handling ${state.units === 1 ? "unit" : "units"} added` : ""}. {state.skipped} skipped.
        </p>
        <a href="/rto/import?source=checks" className="mt-3 inline-block font-medium text-accent-ink underline">Import another file</a>
      </Card>
    );
  }

  if (state.step === "map") {
    return (
      <div className="space-y-4">
        <Notice tone="amber">{state.error}</Notice>
        <ColumnPicker source="checks" fields={CHECK_FIELDS} headers={state.headers} columns={state.columns} missing={state.missing} text={state.text} action={action} pending={pending} open />
        <a href="/rto/import?source=checks" className="inline-block rounded-control px-4 py-2 text-sm text-muted hover:bg-surface">Start again</a>
      </div>
    );
  }

  if (state.step === "preview") {
    const changes = state.rows.filter((r) => r.action.startsWith("add")).length;
    const allColumns = Object.fromEntries(CHECK_FIELDS.map((f) => [f.key, state.columns[f.key] ?? -1]));
    const unmatched = state.rows.filter((r) => r.action === "no-student").map((r) => ({
      line: r.line,
      message: r.note ?? `No CareMatch student matches ${[r.studentId, r.fileName].filter(Boolean).join(", ") || "this row"}. Import them from VETtrak first, or add their student ID or email to this file.`,
    }));
    const byName = state.rows.filter((r) => r.matchedBy === "name" && r.action.startsWith("add")).length;
    return (
      <div className="space-y-4">
        <ColumnPicker source="checks" fields={CHECK_FIELDS} headers={state.headers} columns={state.columns} missing={state.missing} text={state.text} action={action} pending={pending} open={false} />
        <Card>
          <p className="text-sm text-muted">
            Read {state.rows.length} checks. <strong>{changes}</strong> will be added. Nothing has been saved yet.
            {byName > 0 && ` ${byName} ${byName === 1 ? "was" : "were"} matched to a student by name only, so check those before adding.`}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted"><tr><th className="py-1 pr-3">Student</th><th className="pr-3">Check</th><th className="pr-3">Reference</th><th className="pr-3">Expiry</th><th>What happens</th></tr></thead>
              <tbody>
                {state.rows.map((r) => (
                  <tr key={r.line} className="border-t border-line align-top">
                    <td className="py-2 pr-3">
                      <div className="font-medium">{r.matchedName ?? (r.fileName || "Unknown")}</div>
                      <div className="text-xs text-muted">{[r.studentId, r.matchedName && r.fileName && r.fileName !== r.matchedName ? `“${r.fileName}” in file` : ""].filter(Boolean).join(" · ")}</div>
                      {r.matchedBy === "name" && <div className="mt-0.5"><Pill tone="amber">Matched by name</Pill></div>}
                      {r.matchedBy === "email" && <div className="text-xs text-muted">Matched by email</div>}
                    </td>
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
        <ProblemList
          title="Not imported"
          problems={[...unmatched, ...state.errors].sort((a, b) => a.line - b.line)}
          filename="carematch-check-import-problems.csv"
          extra={state.untracked.length > 0 ? state.untracked.map((u) => <li key={u.name}>{u.name}: {u.rows} {u.rows === 1 ? "row" : "rows"}. CareMatch doesn&apos;t track this yet.</li>) : undefined}
        />
        <form action={action} className="flex gap-2">
          <input type="hidden" name="text" value={state.text} />
          <input type="hidden" name="columns" value={JSON.stringify(allColumns)} />
          <input type="hidden" name="intent" value="apply" />
          <Button disabled={pending || changes === 0}>{pending ? "Adding…" : `Add ${changes} ${changes === 1 ? "check" : "checks"}`}</Button>
          <a href="/rto/import?source=checks" className="rounded-control px-4 py-2 text-sm text-muted hover:bg-surface">Start again</a>
        </form>
      </div>
    );
  }

  return (
    <Card>
      <form action={action} className="space-y-3 text-sm">
        <input type="hidden" name="remembered" value={remembered} />
        {state.error && <p className="rounded-control border border-bad/25 bg-bad-soft px-3 py-2 text-ink">{state.error}</p>}
        <label className="block">
          <span className="font-medium">CSV export from your in-house records system</span>
          <input type="file" name="file" accept=".csv,text/csv" className={field} />
        </label>
        <label className="block">
          <span className="font-medium">Or paste the rows</span>
          <textarea name="text" rows={8} value={text} onChange={(e) => setText(e.target.value)} className={`${textareaClass} font-mono text-xs`} placeholder="Student ID,Email,Student name,Check,Reference,Issue date,Expiry date" />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending}>{pending ? "Reading…" : "Preview checks"}</Button>
          <Button type="button" variant="secondary" onClick={() => setText(SAMPLE_CHECKS_CSV)}>Try the sample file</Button>
        </div>
      </form>
    </Card>
  );
}
