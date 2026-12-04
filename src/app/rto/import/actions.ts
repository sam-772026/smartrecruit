"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/session";
import { MAX_IMPORT_CHARS, applyChecks, applyImport, previewChecks, previewImport } from "@/lib/integrations/import-store";
import { parseCsv, STUDENT_FIELDS } from "@/lib/integrations/sms-import";
import { CHECK_FIELDS } from "@/lib/integrations/checks-import";
import { rememberedOverrides, type ColumnMap, type ImportField, type RowProblem } from "@/lib/integrations/csv-columns";

/** Shared by both imports: the file's columns, which field each was read from, and what's missing. */
export interface ColumnsInfo {
  headers: string[];
  columns: ColumnMap;
  missing: string[];
}

export interface PreviewRow {
  studentId: string;
  name: string;
  kind: "create" | "update" | "unchanged";
  linkByEmail: boolean;
  newUnits: string[];
  placementHours: { from: number; to: number } | null;
  renewals: { type: string; expiresAt: string }[];
  addBirthDate: boolean;
}

/** "map": we couldn't find a required column, so the person picks it before anything is read. */
export type ImportState =
  | { step: "idle"; error?: string }
  | ({ step: "map"; text: string; error: string } & ColumnsInfo)
  | ({ step: "preview"; text: string; shape: string; rows: PreviewRow[]; errors: RowProblem[] } & ColumnsInfo)
  | { step: "done"; created: number; updated: number; unchanged: number; skipped: number; errors: number };

async function readText(formData: FormData): Promise<string | { error: string }> {
  const file = formData.get("file");
  let text = String(formData.get("text") ?? "");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_IMPORT_CHARS) return { error: "That file is too big. Split it into files under 2 MB." };
    text = await file.text();
  }
  if (!text.trim()) return { error: "Choose a CSV file or paste the rows." };
  if (text.length > MAX_IMPORT_CHARS) return { error: "That's too much text. Split it into files under 2 MB." };
  return text;
}

function json<T>(v: FormDataEntryValue | null): T | undefined {
  if (typeof v !== "string" || !v) return undefined;
  try {
    const o = JSON.parse(v);
    return o && typeof o === "object" && !Array.isArray(o) ? (o as T) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The person's column choices, lowest priority first: what this browser remembered from earlier
 * imports (by header name), the columns used for the preview, then the pickers on the page.
 */
function columnChoices(formData: FormData, text: string, fields: ImportField[]): Record<string, number> {
  const headers = (parseCsv(text.slice(0, 20_000))[0] ?? []).map((h) => h.trim());
  const out: Record<string, number> = { ...rememberedOverrides(headers, json<Record<string, string>>(formData.get("remembered")), fields) };
  const used = json<Record<string, unknown>>(formData.get("columns")) ?? {};
  for (const f of fields) {
    const v = used[f.key];
    if (typeof v === "number" && Number.isInteger(v)) out[f.key] = v;
    const picked = formData.get(`col_${f.key}`);
    if (typeof picked === "string" && /^-?\d+$/.test(picked)) out[f.key] = Number(picked);
  }
  return out;
}

const MAX_PROBLEMS = 500;

export async function importAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const s = await requireSession("rto");
  const text = await readText(formData);
  if (typeof text !== "string") return { step: "idle", error: text.error };
  const choices = columnChoices(formData, text, STUDENT_FIELDS);

  if (formData.get("intent") === "apply") {
    const r = await applyImport(text, `rto:${s.id}`, choices);
    revalidatePath("/rto");
    return { step: "done", ...r.counts, errors: r.errors };
  }
  const { parsed, plan } = await previewImport(text, choices);
  const cols = { headers: parsed.headers, columns: parsed.columns, missing: parsed.missing };
  if (parsed.missing.length) return { step: "map", text, error: parsed.errors[0].message, ...cols };
  if (!parsed.students.length) return { step: "idle", error: parsed.errors[0]?.message ?? "No students found in the file." };
  return {
    step: "preview", text, shape: parsed.shape, errors: parsed.errors.slice(0, MAX_PROBLEMS), ...cols,
    rows: plan.map((p) => ({
      studentId: p.studentId, name: p.name, kind: p.kind, linkByEmail: p.linkByEmail, newUnits: p.newUnits, placementHours: p.placementHours,
      renewals: p.renewals.map((r) => ({ type: r.type, expiresAt: r.expiresAt.toISOString().slice(0, 10) })),
      addBirthDate: p.addBirthDate,
    })),
  };
}

// ---------- Check records from the in-house system ----------

export interface CheckPreviewRow {
  line: number;
  studentId: string;
  /** The name in the file. */
  fileName: string;
  /** The CareMatch student it matched, if any. */
  matchedName: string | null;
  matchedBy: "id" | "email" | "name" | null;
  check: string;
  number: string | null;
  expiresAt: string | null;
  action: "add-verified" | "add-pending" | "add-unit" | "have-it" | "expired" | "no-student";
  note?: string;
}

export type ChecksState =
  | { step: "idle"; error?: string }
  | ({ step: "map"; text: string; error: string } & ColumnsInfo)
  | ({ step: "preview"; text: string; rows: CheckPreviewRow[]; errors: RowProblem[]; untracked: { name: string; rows: number }[] } & ColumnsInfo)
  | { step: "done"; verified: number; toOps: number; units: number; skipped: number };

export async function checksAction(_prev: ChecksState, formData: FormData): Promise<ChecksState> {
  const s = await requireSession("rto");
  const text = await readText(formData);
  if (typeof text !== "string") return { step: "idle", error: text.error };
  const choices = columnChoices(formData, text, CHECK_FIELDS);
  if (formData.get("intent") === "apply") {
    const r = await applyChecks(text, `rto:${s.id}`, choices);
    revalidatePath("/rto");
    return { step: "done", ...r.counts };
  }
  const { parsed, plan } = await previewChecks(text, choices);
  const cols = { headers: parsed.headers, columns: parsed.columns, missing: parsed.missing };
  if (parsed.missing.length) return { step: "map", text, error: parsed.errors[0].message, ...cols };
  if (!parsed.records.length && !parsed.untracked.length) return { step: "idle", error: parsed.errors[0]?.message ?? "No checks found in the file." };
  return {
    step: "preview", text, errors: parsed.errors.slice(0, MAX_PROBLEMS), untracked: parsed.untracked, ...cols,
    rows: plan.map((p) => ({
      line: p.record.line, studentId: p.record.studentId, fileName: p.record.name || p.record.email || "", matchedName: p.workerName, matchedBy: p.matchedBy,
      check: p.record.rawType, number: p.record.number, expiresAt: p.record.expiresAt?.toISOString().slice(0, 10) ?? null, action: p.action, note: p.note,
    })),
  };
}
