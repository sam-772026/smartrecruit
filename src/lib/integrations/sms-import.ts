/**
 * Student management system import. Most RTO systems (aXcelerate, VETtrak, Wisenet and others)
 * export CSV, so the pilot imports CSV. Two shapes are accepted:
 *  - a student list: one row per student, units as a list separated by ";" or "|"
 *  - a results list: one row per student and unit, with an outcome code (AVETMISS 20, 51, 60)
 * The import only adds: it never deletes a student or removes a completed unit. Run it as a
 * preview first; nothing changes until it's applied.
 */
import { renewedExpiry } from "../alerts";
import { detectColumns, parseDate, withOverrides, type ColumnMap, type ImportField } from "./csv-columns";

/**
 * Splits CSV text into rows. The separator is taken from the header row: commas normally, but tabs
 * or semicolons when the header has those and no commas (some spreadsheet tools save that way).
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  const first = s.slice(0, s.search(/\r|\n|$/));
  const sep = first.includes(",") ? "," : first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

/**
 * The columns a student export can have. VETtrak calls students "clients", and its report
 * templates name columns differently, so each field lists the names we've seen. Anything else can
 * be picked by hand in the preview.
 */
export const STUDENT_FIELDS: ImportField[] = [
  { key: "studentId", label: "Student ID", aliases: ["student id", "client id", "client code", "client number", "student number", "student no", "learner id", "learner number", "student code", "person code", "studentid", "clientid", "id"] },
  { key: "name", label: "Full name", aliases: ["name", "full name", "student name", "client name", "learner name", "student full name", "client full name"] },
  { key: "firstName", label: "First name", aliases: ["first name", "given name", "given names", "firstname", "first given name", "preferred name"] },
  { key: "lastName", label: "Last name", aliases: ["last name", "surname", "family name", "lastname"] },
  { key: "dob", label: "Date of birth", aliases: ["date of birth", "dob", "birth date", "birthdate", "d o b", "birthday", "client date of birth", "student date of birth"] },
  { key: "email", label: "Email", aliases: ["email", "email address", "e mail", "personal email", "student email", "client email"] },
  { key: "phone", label: "Mobile", aliases: ["mobile", "mobile phone", "mobile number", "phone", "phone number", "phone mobile", "contact number"] },
  { key: "course", label: "Course", aliases: ["course code", "qualification code", "course", "qualification", "program code", "national code", "course id"] },
  { key: "units", label: "Units completed (list)", aliases: ["units completed", "completed units", "units"] },
  { key: "unit", label: "Unit code (one per row)", aliases: ["unit code", "unit", "unit id", "unit identifier", "subject code", "subject", "competency code", "module code", "unit of competency code"] },
  { key: "outcome", label: "Outcome", aliases: ["outcome code", "outcome", "result code", "result", "outcome identifier", "final outcome", "outcome national"] },
  { key: "completedOn", label: "Completion date", aliases: ["completion date", "completed", "completed on", "end date", "activity end date", "outcome date", "result date", "date achieved", "date"] },
  { key: "placementHours", label: "Placement hours", aliases: ["placement hours", "work placement hours", "hours completed", "placement hours completed"] },
  { key: "suburb", label: "Suburb", aliases: ["suburb", "city", "locality", "town", "suburb town"] },
];

/** AVETMISS outcome codes that mean the unit is done. */
const COMPLETE = new Set(["20", "51", "60", "c", "ca", "competent", "rpl", "ct", "credit transfer", "pass", "rpl granted"]);

/**
 * Whether an outcome means the unit is done. Systems write it as a code ("20"), a code and its
 * description ("20 - Competency achieved/pass") or words ("Competent", "Credit transfer").
 */
export function isCompleteOutcome(raw: string): boolean {
  const o = raw.trim().toLowerCase();
  if (!o) return true; // no outcome column or blank: the export only lists completed units
  const code = o.match(/^(\d{2})(\D|$)/)?.[1];
  if (code) return COMPLETE.has(code);
  return COMPLETE.has(o) || /^(competen(t|cy achieved)|recognition of prior learning( granted)?|credit transfer|rpl granted)\b/.test(o);
}
const REFRESHER_UNITS: Record<string, "FIRST_AID" | "CPR"> = { HLTAID011: "FIRST_AID", HLTAID009: "CPR" };

export interface ImportedStudent {
  studentId: string;
  name: string;
  email: string | null;
  phone: string | null;
  course: string | null;
  suburb: string | null;
  units: Set<string>;
  placementHours: number | null;
  /** Used with the student ID to confirm who a student is when they sign up themselves. */
  dateOfBirth: Date | null;
  /** Latest completion date of first aid or CPR units issued by us. */
  refreshers: Map<"FIRST_AID" | "CPR", Date>;
}

export interface ParseResult {
  shape: "students" | "results";
  students: ImportedStudent[];
  errors: { line: number; message: string }[];
  /** The file's header row, and which column each field was read from. */
  headers: string[];
  columns: ColumnMap;
  /** Required columns we couldn't find. When set, nothing was read: the person picks the columns. */
  missing: string[];
}

export function parseStudentRecords(text: string, overrides?: Record<string, number>): ParseResult {
  const rows = parseCsv(text);
  const errors: ParseResult["errors"] = [];
  const headers = (rows[0] ?? []).map((h) => h.trim());
  const col = withOverrides(detectColumns(headers, STUDENT_FIELDS), overrides, headers.length, STUDENT_FIELDS);
  const shape = col.unit !== undefined ? "results" : "students";
  const base = { shape, headers, columns: col } as const;
  if (rows.length < 2) return { ...base, students: [], missing: [], errors: [{ line: 1, message: "The file needs a header row and at least one student." }] };
  const missing: string[] = [];
  if (col.studentId === undefined) missing.push("studentId");
  if (col.name === undefined && (col.firstName === undefined || col.lastName === undefined)) missing.push(col.firstName === undefined && col.lastName === undefined ? "name" : col.firstName === undefined ? "firstName" : "lastName");
  if (missing.length) {
    const what = missing.map((k) => { const l = STUDENT_FIELDS.find((f) => f.key === k)!.label; return l[0].toLowerCase() + l.slice(1); }).join(" and ");
    return { ...base, students: [], missing, errors: [{ line: 1, message: `Couldn't find the ${what} column. Pick it from your file's columns below.` }] };
  }
  const get = (r: string[], k: string) => (col[k] !== undefined ? (r[col[k]] ?? "").trim() : "");
  const byId = new Map<string, ImportedStudent>();
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const id = get(r, "studentId").toUpperCase();
    if (!id) return errors.push({ line, message: "Missing student ID; row skipped." });
    const name = get(r, "name") || `${get(r, "firstName")} ${get(r, "lastName")}`.trim();
    let s = byId.get(id);
    if (!s) {
      if (!name) return errors.push({ line, message: `No name for ${id}; row skipped.` });
      s = { studentId: id, name, email: null, phone: null, course: null, suburb: null, units: new Set(), placementHours: null, dateOfBirth: null, refreshers: new Map() };
      byId.set(id, s);
    }
    const email = get(r, "email");
    if (email) {
      if (/^\S+@\S+\.\S+$/.test(email)) s.email = email.toLowerCase();
      else errors.push({ line, message: `"${email}" isn't a valid email; kept the old one.` });
    }
    s.phone = get(r, "phone") || s.phone;
    const dob = get(r, "dob");
    if (dob) {
      const d = parseDate(dob);
      if (d && d.getUTCFullYear() > 1900 && d < new Date()) s.dateOfBirth = d;
      else errors.push({ line, message: `Date of birth "${dob}" isn't a date; ignored.` });
    }
    s.course = get(r, "course") || s.course;
    s.suburb = get(r, "suburb") || s.suburb;
    const hrs = get(r, "placementHours");
    if (hrs) {
      const n = Number(hrs);
      if (Number.isFinite(n) && n >= 0 && n <= 2000) s.placementHours = Math.round(n);
      else errors.push({ line, message: `Placement hours "${hrs}" isn't a number; ignored.` });
    }
    const addUnit = (code: string, done: Date | null) => {
      const u = code.trim().toUpperCase();
      if (!/^[A-Z]{3,}[A-Z0-9]*\d{3}$/.test(u)) return errors.push({ line, message: `"${code}" isn't a unit code; ignored.` });
      s!.units.add(u);
      const r = REFRESHER_UNITS[u];
      if (r && done) {
        const prev = s!.refreshers.get(r);
        if (!prev || done > prev) s!.refreshers.set(r, done);
      }
    };
    if (shape === "students") {
      for (const u of get(r, "units").split(/[;|]/).filter((x) => x.trim())) addUnit(u, null);
    } else {
      const unit = get(r, "unit");
      if (!unit) return;
      if (!isCompleteOutcome(get(r, "outcome"))) return; // not yet competent, withdrawn, continuing
      addUnit(unit, parseDate(get(r, "completedOn")));
    }
  });
  return { ...base, students: [...byId.values()], errors, missing: [] };
}

export interface ExistingStudent {
  id: string;
  studentId: string | null;
  email?: string;
  name: string;
  unitsCompleted: string[];
  placementHours: number;
  dateOfBirth?: Date | null;
  credentials: { type: string; expiresAt: Date | null; status: string }[];
}

export interface PlannedChange {
  studentId: string;
  name: string;
  kind: "create" | "update" | "unchanged";
  workerId: string | null;
  /** The student signed up before being imported (same email, no student ID yet): link the ID. */
  linkByEmail: boolean;
  newUnits: string[];
  placementHours: { from: number; to: number } | null;
  renewals: { type: "FIRST_AID" | "CPR"; completedOn: Date; expiresAt: Date }[];
  /** The record has no date of birth yet and the file has one. A date already saved is never changed. */
  addBirthDate: boolean;
  data: ImportedStudent;
}

/** Works out what an import would change, without changing anything. */
export function planImport(students: ImportedStudent[], existing: ExistingStudent[], now: Date): PlannedChange[] {
  const byId = new Map(existing.filter((e) => e.studentId).map((e) => [e.studentId!.toUpperCase(), e]));
  const unlinked = new Map(existing.filter((e) => !e.studentId && e.email).map((e) => [e.email!.toLowerCase(), e]));
  return students.map((s) => {
    let e = byId.get(s.studentId);
    let linkByEmail = false;
    if (!e && s.email && (e = unlinked.get(s.email))) { linkByEmail = true; unlinked.delete(s.email); }
    const have = new Set(e?.unitsCompleted ?? []);
    const newUnits = [...s.units].filter((u) => !have.has(u)).sort();
    const placementHours = s.placementHours !== null && s.placementHours > (e?.placementHours ?? 0) ? { from: e?.placementHours ?? 0, to: s.placementHours } : null;
    const renewals: PlannedChange["renewals"] = [];
    for (const [type, completedOn] of s.refreshers) {
      const expiresAt = renewedExpiry(type, completedOn)!;
      if (expiresAt <= now) continue; // too old to count
      const current = (e?.credentials ?? []).filter((c) => c.type === type && c.status === "VERIFIED").map((c) => c.expiresAt?.getTime() ?? Infinity);
      if (current.some((t) => t >= expiresAt.getTime())) continue; // already have one at least as new
      renewals.push({ type, completedOn, expiresAt });
    }
    const addBirthDate = Boolean(e && !e.dateOfBirth && s.dateOfBirth);
    const kind = !e ? "create" : linkByEmail || newUnits.length || placementHours || renewals.length || addBirthDate ? "update" : "unchanged";
    return { studentId: s.studentId, name: s.name, kind, workerId: e?.id ?? null, linkByEmail, newUnits, placementHours, renewals, addBirthDate, data: s };
  });
}
