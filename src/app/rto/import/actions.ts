"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/session";
import { MAX_IMPORT_CHARS, applyChecks, applyImport, previewChecks, previewImport } from "@/lib/integrations/import-store";

export interface PreviewRow {
  studentId: string;
  name: string;
  kind: "create" | "update" | "unchanged";
  newUnits: string[];
  placementHours: { from: number; to: number } | null;
  renewals: { type: string; expiresAt: string }[];
}

export type ImportState =
  | { step: "idle"; error?: string }
  | { step: "preview"; text: string; shape: string; rows: PreviewRow[]; errors: { line: number; message: string }[] }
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

export async function importAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const s = await requireSession("rto");
  const text = await readText(formData);
  if (typeof text !== "string") return { step: "idle", error: text.error };

  if (formData.get("intent") === "apply") {
    const r = await applyImport(text, `rto:${s.id}`);
    revalidatePath("/rto");
    return { step: "done", ...r.counts, errors: r.errors };
  }
  const { parsed, plan } = await previewImport(text);
  if (!parsed.students.length) return { step: "idle", error: parsed.errors[0]?.message ?? "No students found in the file." };
  return {
    step: "preview", text, shape: parsed.shape, errors: parsed.errors.slice(0, 50),
    rows: plan.map((p) => ({
      studentId: p.studentId, name: p.name, kind: p.kind, newUnits: p.newUnits, placementHours: p.placementHours,
      renewals: p.renewals.map((r) => ({ type: r.type, expiresAt: r.expiresAt.toISOString().slice(0, 10) })),
    })),
  };
}

// ---------- Check records from the in-house system ----------

export interface CheckPreviewRow {
  line: number;
  studentId: string;
  name: string;
  check: string;
  number: string | null;
  expiresAt: string | null;
  action: "add-verified" | "add-pending" | "add-unit" | "have-it" | "expired" | "no-student";
}

export type ChecksState =
  | { step: "idle"; error?: string }
  | { step: "preview"; text: string; rows: CheckPreviewRow[]; errors: { line: number; message: string }[]; untracked: { name: string; rows: number }[] }
  | { step: "done"; verified: number; toOps: number; units: number; skipped: number };

export async function checksAction(_prev: ChecksState, formData: FormData): Promise<ChecksState> {
  const s = await requireSession("rto");
  const text = await readText(formData);
  if (typeof text !== "string") return { step: "idle", error: text.error };
  if (formData.get("intent") === "apply") {
    const r = await applyChecks(text, `rto:${s.id}`);
    revalidatePath("/rto");
    return { step: "done", ...r.counts };
  }
  const { parsed, plan } = await previewChecks(text);
  if (!parsed.records.length && !parsed.untracked.length) return { step: "idle", error: parsed.errors[0]?.message ?? "No checks found in the file." };
  return {
    step: "preview", text, errors: parsed.errors.slice(0, 50), untracked: parsed.untracked,
    rows: plan.map((p) => ({
      line: p.record.line, studentId: p.record.studentId, name: p.workerName ?? p.record.name, check: p.record.rawType,
      number: p.record.number, expiresAt: p.record.expiresAt?.toISOString().slice(0, 10) ?? null, action: p.action,
    })),
  };
}
