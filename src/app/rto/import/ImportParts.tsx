"use client";
import { useEffect, useState } from "react";
import { Button, Card, fieldClass } from "@/components/ui";
import { problemsCsv, type ColumnMap, type ImportField, type RowProblem } from "@/lib/integrations/csv-columns";

export type ImportSource = "students" | "checks";

const storageKey = (source: ImportSource) => `carematch-import-columns-${source}`;

/** Column choices this browser remembered (header name → field), as JSON for a hidden input. */
export function useRemembered(source: ImportSource): string {
  const [value, setValue] = useState("");
  useEffect(() => {
    try {
      setValue(localStorage.getItem(storageKey(source)) ?? "");
    } catch {
      // Private window or blocked storage: the import still works, it just won't remember.
    }
  }, [source]);
  return value;
}

function remember(source: ImportSource, headers: string[], form: HTMLFormElement, fields: ImportField[]) {
  try {
    const saved: Record<string, string> = JSON.parse(localStorage.getItem(storageKey(source)) ?? "{}");
    for (const f of fields) {
      const v = (form.elements.namedItem(`col_${f.key}`) as HTMLSelectElement | null)?.value;
      if (v === undefined) continue;
      for (const [h, k] of Object.entries(saved)) if (k === f.key) delete saved[h];
      const i = Number(v);
      if (i >= 0 && headers[i]) saved[headers[i]] = f.key;
    }
    localStorage.setItem(storageKey(source), JSON.stringify(saved));
  } catch {
    // Not remembered; nothing else depends on it.
  }
}

/**
 * Shows which column of the file each piece of information was read from, and lets the person
 * change any of them. Their choice is remembered in this browser for the next file with the same
 * column names.
 */
export function ColumnPicker({
  source, fields, headers, columns, missing, text, action, pending, open,
}: {
  source: ImportSource;
  fields: ImportField[];
  headers: string[];
  columns: ColumnMap;
  missing: string[];
  text: string;
  action: (fd: FormData) => void;
  pending: boolean;
  open: boolean;
}) {
  const found = fields.filter((f) => columns[f.key] !== undefined).length;
  return (
    <Card className="text-sm">
      <details open={open}>
        <summary className="cursor-pointer font-semibold">
          Columns: {found} of {fields.length} found{missing.length ? ", some needed columns are missing" : ""}
        </summary>
        <p className="mt-2 text-muted">
          Check that each item is read from the right column of your file. Change any that are wrong and check again. This browser remembers your choices for next time.
        </p>
        <form action={action} onSubmit={(e) => remember(source, headers, e.currentTarget, fields)} className="mt-3 space-y-3">
          <input type="hidden" name="text" value={text} />
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <label key={f.key} className="block">
                <span className={`font-medium ${missing.includes(f.key) ? "text-bad" : ""}`}>{f.label}{missing.includes(f.key) ? " (needed)" : ""}</span>
                <select name={`col_${f.key}`} defaultValue={String(columns[f.key] ?? -1)} className={fieldClass}>
                  <option value="-1">Not in this file</option>
                  {headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
              </label>
            ))}
          </div>
          <Button variant="secondary" disabled={pending}>{pending ? "Reading…" : "Check again with these columns"}</Button>
        </form>
      </details>
    </Card>
  );
}

/** Lists rows that won't be imported, with a download so they can be fixed in the source system. */
export function ProblemList({ title, problems, extra, filename }: { title: string; problems: RowProblem[]; extra?: React.ReactNode; filename: string }) {
  if (!problems.length && !extra) return null;
  const download = () => {
    const url = URL.createObjectURL(new Blob(["﻿" + problemsCsv(problems)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };
  const shown = problems.slice(0, 50);
  return (
    <Card className="border-warn/25 bg-warn-soft text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{title}</p>
        {problems.length > 0 && <button type="button" onClick={download} className="font-medium text-accent-ink underline">Download as a spreadsheet</button>}
      </div>
      <ul className="mt-1 list-disc pl-5">
        {extra}
        {shown.map((e, i) => <li key={i}>Line {e.line}: {e.message}</li>)}
        {problems.length > shown.length && <li>And {problems.length - shown.length} more in the download.</li>}
      </ul>
    </Card>
  );
}
