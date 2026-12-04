/**
 * Import of check records (NDIS screening, police check, first aid, CPR, vaccinations, manual
 * handling) from the RTO's in-house records system. One row per check. Like the student import it
 * only adds: it never removes or downgrades a check already in CareMatch.
 *
 * Trust: courses the RTO runs or records itself (first aid, CPR, vaccinations) arrive verified as an
 * RTO record. Government clearances (NDIS screening, police check, WWCC, AHPRA, visa) arrive as
 * pending and ops confirms them on the official register, because CareMatch must be linked as an
 * employer and needs to see the current status, not a number recorded some time ago.
 */
import type { CredentialType } from "../compliance";
import { parseCsv } from "./sms-import";
import { detectColumns, parseDate, withOverrides, type ColumnMap, type ImportField } from "./csv-columns";
import { normaliseNumber } from "./checks";

export const RTO_TRUSTED: CredentialType[] = ["FIRST_AID", "CPR", "FLU_VACCINE", "CODE_OF_CONDUCT"];

/** Words in the "check" column, matched in order. Unit codes count too. */
const TYPE_WORDS: [RegExp, CredentialType | "MANUAL_HANDLING"][] = [
  [/ndis|worker screening/i, "NDIS_SCREENING"],
  [/police|criminal|npc/i, "POLICE_CHECK"],
  [/children|wwc/i, "WWCC"],
  [/ahpra|registration/i, "AHPRA"],
  [/visa|vevo|work rights/i, "VISA_WORK_RIGHTS"],
  [/cpr|resuscitation|hltaid009/i, "CPR"],
  [/first aid|hltaid011|hltaid012/i, "FIRST_AID"],
  [/flu|influenza/i, "FLU_VACCINE"],
  [/code of conduct|orientation/i, "CODE_OF_CONDUCT"],
  [/manual handling|hltwhs005|chcwhs/i, "MANUAL_HANDLING"],
];

/** The columns a check export can have. Anything else can be picked by hand in the preview. */
export const CHECK_FIELDS: ImportField[] = [
  { key: "studentId", label: "Student ID", aliases: ["student id", "client id", "client code", "vettrak id", "vettrak client id", "student number", "student no", "learner id", "studentid", "id"] },
  { key: "email", label: "Email", aliases: ["email", "email address", "e mail", "student email", "personal email"] },
  { key: "name", label: "Full name", aliases: ["name", "full name", "student name", "student", "client name", "person"] },
  { key: "firstName", label: "First name", aliases: ["first name", "given name", "given names", "firstname"] },
  { key: "lastName", label: "Last name", aliases: ["last name", "surname", "family name", "lastname"] },
  { key: "check", label: "Which check", aliases: ["check", "check type", "check name", "type", "credential", "credential type", "record", "record type", "item", "compliance item", "requirement", "document", "document type", "certificate", "description"] },
  { key: "number", label: "Reference or number", aliases: ["reference", "reference number", "number", "ref", "certificate number", "clearance number", "id number", "card number", "check number", "screening number"] },
  { key: "issuedOn", label: "Issue date", aliases: ["issue date", "issued", "date issued", "issued on", "completion date", "completed", "date completed", "date given", "date"] },
  { key: "expiresOn", label: "Expiry date", aliases: ["expiry date", "expiry", "expires", "expires on", "expiration", "expiration date", "valid until", "valid to", "due", "due date", "renewal date"] },
];

export interface CheckRecord {
  line: number;
  /** Blank when the file has no student ID column: the row is matched by email or name instead. */
  studentId: string;
  email: string | null;
  name: string;
  type: CredentialType | "MANUAL_HANDLING";
  rawType: string;
  number: string | null;
  issuedAt: Date | null;
  expiresAt: Date | null;
}

export interface CheckParseResult {
  records: CheckRecord[];
  errors: { line: number; message: string }[];
  /** Check names we don't track yet, with how many rows each. */
  untracked: { name: string; rows: number }[];
  headers: string[];
  columns: ColumnMap;
  /** Required columns we couldn't find. When set, nothing was read: the person picks the columns. */
  missing: string[];
}

export function checkTypeFor(raw: string): CredentialType | "MANUAL_HANDLING" | null {
  return TYPE_WORDS.find(([re]) => re.test(raw))?.[1] ?? null;
}

export function parseCheckRecords(text: string, overrides?: Record<string, number>): CheckParseResult {
  const rows = parseCsv(text);
  const errors: CheckParseResult["errors"] = [];
  const headers = (rows[0] ?? []).map((h) => h.trim());
  const col = withOverrides(detectColumns(headers, CHECK_FIELDS), overrides, headers.length, CHECK_FIELDS);
  const empty = (message: string, missing: string[] = []): CheckParseResult => ({ records: [], errors: [{ line: 1, message }], untracked: [], headers, columns: col, missing });
  if (rows.length < 2) return empty("The file needs a header row and at least one check.");
  const canMatch = col.studentId !== undefined || col.email !== undefined || col.name !== undefined || (col.firstName !== undefined && col.lastName !== undefined);
  if (!canMatch) return empty("Couldn't find a column that says who the check belongs to (student ID, email or name). Pick it from your file's columns below.", ["studentId"]);
  if (col.check === undefined) return empty("Couldn't find a column saying which check it is (for example Check, Type or Credential). Pick it from your file's columns below.", ["check"]);
  const get = (r: string[], k: string) => (col[k] !== undefined ? (r[col[k]] ?? "").trim() : "");

  const records: CheckRecord[] = [];
  const untracked = new Map<string, number>();
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const studentId = get(r, "studentId").toUpperCase();
    const rawEmail = get(r, "email").toLowerCase();
    const email = /^\S+@\S+\.\S+$/.test(rawEmail) ? rawEmail : null;
    const name = get(r, "name") || `${get(r, "firstName")} ${get(r, "lastName")}`.trim();
    if (!studentId && !email && !name) return errors.push({ line, message: "No student ID, email or name; row skipped." });
    const rawType = get(r, "check");
    const type = checkTypeFor(rawType);
    if (!type) {
      const k = rawType || "(blank)";
      untracked.set(k, (untracked.get(k) ?? 0) + 1);
      return;
    }
    const exp = get(r, "expiresOn");
    const expiresAt = exp ? parseDate(exp) : null;
    if (exp && !expiresAt) return errors.push({ line, message: `Expiry "${exp}" isn't a date; row skipped.` });
    const iss = get(r, "issuedOn");
    const issuedAt = iss ? parseDate(iss) : null;
    if (iss && !issuedAt) errors.push({ line, message: `Issue date "${iss}" isn't a date; ignored.` });
    const number = get(r, "number") ? normaliseNumber(get(r, "number")) : null;
    records.push({ line, studentId, email, name, type, rawType, number, issuedAt, expiresAt });
  });
  return { records, errors, untracked: [...untracked].map(([name, rows]) => ({ name, rows })), headers, columns: col, missing: [] };
}

export interface CheckHolder {
  id: string;
  studentId: string | null;
  email?: string | null;
  name: string;
  unitsCompleted: string[];
  credentials: { type: string; status: string; number: string | null; expiresAt: Date | null }[];
}

export interface PlannedCheck {
  record: CheckRecord;
  workerId: string | null;
  workerName: string | null;
  /** How the row was matched to a student. A name match is shown so a person can check it. */
  matchedBy: "id" | "email" | "name" | null;
  /** add-verified: an RTO record. add-pending: ops confirms it. add-unit: manual handling unit. */
  action: "add-verified" | "add-pending" | "add-unit" | "have-it" | "expired" | "no-student";
  /** Why a row wasn't matched, when there's more to say than "not found". */
  note?: string;
}

/** "Taylor, Josh" and "josh  TAYLOR" both become "josh taylor". */
export function nameKey(n: string): string {
  const t = n.includes(",") ? n.split(",").slice(1).join(" ") + " " + n.split(",")[0] : n;
  return t.toLowerCase().replace(/[^a-z\s'-]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Works out what importing these checks would do, without changing anything.
 * Rows are matched to students by student ID, then email, then full name (only when exactly one
 * student has that name). Checks earlier in the same file count as "already have it", so a file
 * with the same row twice, or the same file imported twice, never adds a check twice.
 */
export function planCheckImport(records: CheckRecord[], workers: CheckHolder[], now: Date): PlannedCheck[] {
  const byId = new Map(workers.filter((w) => w.studentId).map((w) => [w.studentId!.toUpperCase(), w]));
  const byEmail = new Map(workers.filter((w) => w.email).map((w) => [w.email!.toLowerCase(), w]));
  const byName = new Map<string, CheckHolder[]>();
  for (const w of workers) byName.set(nameKey(w.name), [...(byName.get(nameKey(w.name)) ?? []), w]);
  // What each student will have after the rows above are applied.
  const creds = new Map(workers.map((w) => [w.id, [...w.credentials]]));
  const units = new Map(workers.map((w) => [w.id, new Set(w.unitsCompleted)]));

  return records.map((record) => {
    let w: CheckHolder | undefined;
    let matchedBy: PlannedCheck["matchedBy"] = null;
    let note: string | undefined;
    if (record.studentId && (w = byId.get(record.studentId))) matchedBy = "id";
    else if (record.email && (w = byEmail.get(record.email))) matchedBy = "email";
    else if (record.name) {
      const same = byName.get(nameKey(record.name)) ?? [];
      if (same.length === 1) { w = same[0]; matchedBy = "name"; }
      else if (same.length > 1) note = `${same.length} students are called ${record.name}. Add their student ID or email to the file.`;
    }
    const base = { record, workerId: w?.id ?? null, workerName: w?.name ?? null, matchedBy };
    if (!w) return { ...base, action: "no-student" as const, note };
    if (record.type === "MANUAL_HANDLING") {
      const have = units.get(w.id)!;
      if (have.has("HLTWHS005")) return { ...base, action: "have-it" as const };
      have.add("HLTWHS005");
      return { ...base, action: "add-unit" as const };
    }
    if (record.expiresAt && record.expiresAt <= now) return { ...base, action: "expired" as const };
    const t = record.expiresAt?.getTime() ?? Infinity;
    const list = creds.get(w.id)!;
    const already = list.some(
      (c) => c.type === record.type && c.status !== "REJECTED" && ((c.expiresAt?.getTime() ?? Infinity) >= t || (!!record.number && c.number === record.number)),
    );
    if (already) return { ...base, action: "have-it" as const };
    const verified = RTO_TRUSTED.includes(record.type);
    list.push({ type: record.type, status: verified ? "VERIFIED" : "PENDING", number: record.number, expiresAt: record.expiresAt });
    return { ...base, action: verified ? ("add-verified" as const) : ("add-pending" as const) };
  });
}
