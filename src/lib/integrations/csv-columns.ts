/**
 * Shared helpers for CSV imports from other systems (VETtrak, the RTO's in-house records system).
 * Exports from these systems vary: column names change between report templates, dates come in
 * several formats and some tools save tab or semicolon separated files. So:
 *  - columns are found by a list of likely names, ignoring case, spaces and punctuation, and
 *  - a person can override any column in the preview (and the browser remembers that choice).
 */

export interface ImportField {
  key: string;
  /** Plain label shown in the column picker. */
  label: string;
  /** Header names we recognise, most specific first. Compared after normalising. */
  aliases: string[];
}

/** Column index for each field we found. A field that is missing has no key. */
export type ColumnMap = Record<string, number>;

/** Lower case, punctuation and underscores as spaces, single spaces. "Client_ID #" → "client id". */
export function normaliseHeader(h: string): string {
  return h.replace(/^﻿/, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Finds each field's column. Exact names win, in alias order (so "Student ID" beats "USI" whichever
 * comes first in the file). Then a header that contains a two-word alias ("VETtrak Client ID")
 * counts, as long as no other field already took that column.
 */
export function detectColumns(headers: string[], fields: ImportField[]): ColumnMap {
  const norm = headers.map(normaliseHeader);
  const used = new Set<number>();
  const col: ColumnMap = {};
  for (const f of fields) {
    for (const a of f.aliases.map(normaliseHeader)) {
      const i = norm.findIndex((h, idx) => h === a && !used.has(idx));
      if (i >= 0) { col[f.key] = i; used.add(i); break; }
    }
  }
  for (const f of fields) {
    if (col[f.key] !== undefined) continue;
    for (const a of f.aliases.map(normaliseHeader).filter((x) => x.includes(" "))) {
      const i = norm.findIndex((h, idx) => !used.has(idx) && ` ${h} `.includes(` ${a} `));
      if (i >= 0) { col[f.key] = i; used.add(i); break; }
    }
  }
  return col;
}

/**
 * Applies a person's choices on top of what was detected. A choice is a column index, or -1 for
 * "not in this file". Out-of-range indexes are ignored.
 */
export function withOverrides(detected: ColumnMap, overrides: Record<string, number> | undefined, width: number, fields: ImportField[]): ColumnMap {
  if (!overrides) return detected;
  const col: ColumnMap = { ...detected };
  for (const f of fields) {
    const v = overrides[f.key];
    if (v === undefined || !Number.isInteger(v)) continue;
    if (v === -1) delete col[f.key];
    else if (v >= 0 && v < width) col[f.key] = v;
  }
  return col;
}

/** Turns remembered choices (header name → field) into overrides for this file's headers. */
export function rememberedOverrides(headers: string[], remembered: Record<string, string> | undefined, fields: ImportField[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (!remembered) return out;
  const keys = new Set(fields.map((f) => f.key));
  const norm = headers.map(normaliseHeader);
  for (const [header, key] of Object.entries(remembered)) {
    if (!keys.has(key)) continue;
    const i = norm.indexOf(normaliseHeader(header));
    if (i >= 0) out[key] = i;
  }
  return out;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function ymd(y: number, m: number, d: number): Date | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCDate() === d ? dt : null; // rejects 31/02
}

/**
 * Reads the date formats Australian systems and Excel produce: 25/11/2026, 25-11-2026, 25.11.2026,
 * 25/11/26, 2026-11-25, 25-Nov-2026, 25 November 2026, each optionally followed by a time.
 * Day comes before month, as in Australia.
 */
export function parseDate(v: string): Date | null {
  const t = v.trim().replace(/[T ]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(am|pm)?(Z|[+-]\d{2}:?\d{2})?$/i, "").trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) return ymd(+m[3], +m[2], +m[1]);
  m = t.match(/^(\d{1,2})[-\s/]([a-z]{3,9})\.?[-\s/,]+(\d{2}|\d{4})$/i);
  if (m) {
    const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mo >= 0) return ymd(+m[3], mo + 1, +m[1]);
  }
  return null;
}

/** One problem with a row, as shown in the preview and in the downloadable error report. */
export interface RowProblem {
  line: number;
  message: string;
}

/** A spreadsheet-safe CSV of problems, so the RTO can fix them in the source system. */
export function problemsCsv(problems: RowProblem[]): string {
  const cell = (s: string) => {
    const v = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return ["Line in your file,Problem", ...problems.map((p) => `${p.line},${cell(p.message)}`)].join("\r\n") + "\r\n";
}
