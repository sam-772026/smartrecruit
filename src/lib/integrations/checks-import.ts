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

const ALIASES: Record<string, string[]> = {
  studentId: ["student id", "studentid", "student_id", "client id", "learner id", "student number"],
  name: ["name", "full name", "student name", "student"],
  check: ["check", "check type", "type", "credential", "record", "item", "compliance item", "document"],
  number: ["number", "reference", "ref", "certificate number", "clearance number", "id number", "card number"],
  issuedOn: ["issued", "issue date", "date issued", "completed", "completion date", "date", "date given"],
  expiresOn: ["expiry", "expires", "expiry date", "expiration", "expiration date", "valid until", "due"],
};

export interface CheckRecord {
  line: number;
  studentId: string;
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
}

function parseDate(v: string): Date | null {
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return null;
}

export function checkTypeFor(raw: string): CredentialType | "MANUAL_HANDLING" | null {
  return TYPE_WORDS.find(([re]) => re.test(raw))?.[1] ?? null;
}

export function parseCheckRecords(text: string): CheckParseResult {
  const rows = parseCsv(text);
  const errors: CheckParseResult["errors"] = [];
  const empty = (message: string): CheckParseResult => ({ records: [], errors: [{ line: 1, message }], untracked: [] });
  if (rows.length < 2) return empty("The file needs a header row and at least one check.");
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col: Record<string, number> = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) col[key] = i;
  }
  if (col.studentId === undefined) return empty("Couldn't find a student ID column.");
  if (col.check === undefined) return empty("Couldn't find a column saying which check it is (Check, Type or Credential).");
  const get = (r: string[], k: string) => (col[k] !== undefined ? (r[col[k]] ?? "").trim() : "");

  const records: CheckRecord[] = [];
  const untracked = new Map<string, number>();
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const studentId = get(r, "studentId").toUpperCase();
    if (!studentId) return errors.push({ line, message: "Missing student ID; row skipped." });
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
    records.push({ line, studentId, name: get(r, "name"), type, rawType, number, issuedAt, expiresAt });
  });
  return { records, errors, untracked: [...untracked].map(([name, rows]) => ({ name, rows })) };
}

export interface CheckHolder {
  id: string;
  studentId: string | null;
  name: string;
  unitsCompleted: string[];
  credentials: { type: string; status: string; number: string | null; expiresAt: Date | null }[];
}

export interface PlannedCheck {
  record: CheckRecord;
  workerId: string | null;
  workerName: string | null;
  /** add-verified: an RTO record. add-pending: ops confirms it. add-unit: manual handling unit. */
  action: "add-verified" | "add-pending" | "add-unit" | "have-it" | "expired" | "no-student";
}

/** Works out what importing these checks would do, without changing anything. */
export function planCheckImport(records: CheckRecord[], workers: CheckHolder[], now: Date): PlannedCheck[] {
  const byId = new Map(workers.filter((w) => w.studentId).map((w) => [w.studentId!.toUpperCase(), w]));
  return records.map((record) => {
    const w = byId.get(record.studentId);
    const base = { record, workerId: w?.id ?? null, workerName: w?.name ?? null };
    if (!w) return { ...base, action: "no-student" as const };
    if (record.type === "MANUAL_HANDLING") {
      return { ...base, action: w.unitsCompleted.includes("HLTWHS005") ? ("have-it" as const) : ("add-unit" as const) };
    }
    if (record.expiresAt && record.expiresAt <= now) return { ...base, action: "expired" as const };
    const t = record.expiresAt?.getTime() ?? Infinity;
    const already = w.credentials.some(
      (c) => c.type === record.type && c.status !== "REJECTED" && ((c.expiresAt?.getTime() ?? Infinity) >= t || (!!record.number && c.number === record.number)),
    );
    if (already) return { ...base, action: "have-it" as const };
    return { ...base, action: RTO_TRUSTED.includes(record.type) ? ("add-verified" as const) : ("add-pending" as const) };
  });
}
