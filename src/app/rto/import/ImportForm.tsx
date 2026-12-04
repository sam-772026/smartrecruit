"use client";
import { useActionState, useState } from "react";
import { Button, Card, Notice, Pill, fieldClass, textareaClass } from "@/components/ui";
import { SAMPLE_RESULTS_CSV } from "@/lib/integrations/sample-import";
import { STUDENT_FIELDS } from "@/lib/integrations/sms-import";
import { importAction, type ImportState } from "./actions";
import { ColumnPicker, ProblemList, useRemembered } from "./ImportParts";

const KIND = { create: ["green", "New student"], update: ["blue", "Update"], unchanged: ["grey", "No change"] } as const;
const CRED = { FIRST_AID: "First aid", CPR: "CPR" } as Record<string, string>;
const field = fieldClass;

export function ImportForm() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importAction, { step: "idle" });
  const [text, setText] = useState("");
  const remembered = useRemembered("students");

  if (state.step === "done") {
    return (
      <Card className="border-ok/25 bg-ok-soft text-sm">
        <p className="font-semibold">Import finished</p>
        <p className="mt-1">
          {state.created} new {state.created === 1 ? "student" : "students"}, {state.updated} updated, {state.unchanged} unchanged
          {state.skipped ? `, ${state.skipped} skipped because the email is already used` : ""}.
          {state.errors ? ` ${state.errors} ${state.errors === 1 ? "row was" : "rows were"} ignored, as shown in the preview.` : ""}
        </p>
        <a href="/rto/import" className="mt-3 inline-block font-medium text-accent-ink underline">Import another file</a>
      </Card>
    );
  }

  if (state.step === "map") {
    return (
      <div className="space-y-4">
        <Notice tone="amber">{state.error}</Notice>
        <ColumnPicker source="students" fields={STUDENT_FIELDS} headers={state.headers} columns={state.columns} missing={state.missing} text={state.text} action={action} pending={pending} open />
        <a href="/rto/import" className="inline-block rounded-control px-4 py-2 text-sm text-muted hover:bg-surface">Start again</a>
      </div>
    );
  }

  if (state.step === "preview") {
    const changes = state.rows.filter((r) => r.kind !== "unchanged").length;
    const allColumns = Object.fromEntries(STUDENT_FIELDS.map((f) => [f.key, state.columns[f.key] ?? -1]));
    return (
      <div className="space-y-4">
        <ColumnPicker source="students" fields={STUDENT_FIELDS} headers={state.headers} columns={state.columns} missing={state.missing} text={state.text} action={action} pending={pending} open={false} />
        <Card>
          <p className="text-sm text-muted">
            Read a {state.shape === "results" ? "results list (one row per unit)" : "student list"} with {state.rows.length} students.{" "}
            <strong>{changes}</strong> will change. Nothing has been saved yet.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr><th className="py-1 pr-3">Student</th><th className="pr-3">Change</th><th className="pr-3">New units</th><th className="pr-3">Placement</th><th>First aid and CPR</th></tr>
              </thead>
              <tbody>
                {state.rows.map((r) => (
                  <tr key={r.studentId} className="border-t border-line align-top">
                    <td className="py-2 pr-3"><div className="font-medium">{r.name}</div><div className="text-xs text-muted">{r.studentId}</div></td>
                    <td className="pr-3 pt-2">
                      <Pill tone={KIND[r.kind][0]}>{KIND[r.kind][1]}</Pill>
                      {r.linkByEmail && <div className="mt-1 text-xs text-muted">Already signed up with this email; the student ID will be added to their account.</div>}
                      {r.addBirthDate && <div className="mt-1 text-xs text-muted">Date of birth added, so they can sign up themselves.</div>}
                    </td>
                    <td className="pr-3 pt-2 text-xs">{r.newUnits.join(", ") || "None"}</td>
                    <td className="pr-3 pt-2 text-xs">{r.placementHours ? `${r.placementHours.from} → ${r.placementHours.to} hours` : "No change"}</td>
                    <td className="pt-2 text-xs">{r.renewals.map((x) => `${CRED[x.type]} valid to ${x.expiresAt}`).join("; ") || "No change"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <ProblemList title="Rows to check" problems={state.errors} filename="carematch-student-import-problems.csv" />
        <form action={action} className="flex gap-2">
          <input type="hidden" name="text" value={state.text} />
          <input type="hidden" name="columns" value={JSON.stringify(allColumns)} />
          <input type="hidden" name="intent" value="apply" />
          <Button disabled={pending || changes === 0}>{pending ? "Applying…" : `Apply ${changes} ${changes === 1 ? "change" : "changes"}`}</Button>
          <a href="/rto/import" className="rounded-control px-4 py-2 text-sm text-muted hover:bg-surface">Start again</a>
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
          <span className="font-medium">CSV export from your student management system</span>
          <input type="file" name="file" accept=".csv,text/csv" className={field} />
        </label>
        <label className="block">
          <span className="font-medium">Or paste the rows</span>
          <textarea name="text" rows={8} value={text} onChange={(e) => setText(e.target.value)} className={`${textareaClass} font-mono text-xs`} placeholder="Student ID,First name,Last name,Unit code,Outcome,Completion date" />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending}>{pending ? "Reading…" : "Preview changes"}</Button>
          <Button type="button" variant="secondary" onClick={() => setText(SAMPLE_RESULTS_CSV)}>Try the sample file</Button>
        </div>
      </form>
    </Card>
  );
}
