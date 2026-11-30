/**
 * Student management system import. Most RTO systems (aXcelerate, VETtrak, Wisenet and others)
 * export CSV, so the pilot imports CSV. Two shapes are accepted:
 *  - a student list: one row per student, units as a list separated by ";" or "|"
 *  - a results list: one row per student and unit, with an outcome code (AVETMISS 20, 51, 60)
 * The import only adds: it never deletes a student or removes a completed unit. Run it as a
 * preview first; nothing changes until it's applied.
 */
import { renewedExpiry } from "../alerts";

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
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

const ALIASES: Record<string, string[]> = {
  studentId: ["student id", "studentid", "student_id", "client id", "clientid", "learner id", "usi"],
  name: ["name", "full name", "student name"],
  firstName: ["first name", "given name", "firstname", "given_name"],
  lastName: ["last name", "surname", "family name", "lastname", "family_name"],
  email: ["email", "email address"],
  phone: ["mobile", "phone", "mobile phone", "phone number"],
  course: ["course", "course code", "qualification", "qualification code"],
  units: ["units completed", "units", "completed units", "units_completed"],
  unit: ["unit", "unit code", "subject", "subject code", "unit_code"],
  outcome: ["outcome", "outcome code", "result"],
  completedOn: ["completed", "completion date", "date", "end date", "completed on", "outcome date"],
  placementHours: ["placement hours", "work placement hours", "placement_hours"],
  suburb: ["suburb", "city", "locality"],
};

/** AVETMISS outcome codes that mean the unit is done. */
const COMPLETE = new Set(["20", "51", "60", "c", "competent", "rpl", "ct", "credit transfer"]);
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
  /** Latest completion date of first aid or CPR units issued by us. */
  refreshers: Map<"FIRST_AID" | "CPR", Date>;
}

export interface ParseResult {
  shape: "students" | "results";
  students: ImportedStudent[];
  errors: { line: number; message: string }[];
}

function parseDate(v: string): Date | null {
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // Australian day/month/year
  if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return null;
}

export function parseStudentRecords(text: string): ParseResult {
  const rows = parseCsv(text);
  const errors: ParseResult["errors"] = [];
  if (rows.length < 2) return { shape: "students", students: [], errors: [{ line: 1, message: "The file needs a header row and at least one student." }] };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col: Record<string, number> = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) col[key] = i;
  }
  const shape = col.unit !== undefined ? "results" : "students";
  if (col.studentId === undefined) return { shape, students: [], errors: [{ line: 1, message: "Couldn't find a student ID column." }] };
  if (col.name === undefined && (col.firstName === undefined || col.lastName === undefined)) {
    return { shape, students: [], errors: [{ line: 1, message: "Couldn't find a name column (Name, or First name and Last name)." }] };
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
      s = { studentId: id, name, email: null, phone: null, course: null, suburb: null, units: new Set(), placementHours: null, refreshers: new Map() };
      byId.set(id, s);
    }
    const email = get(r, "email");
    if (email) {
      if (/^\S+@\S+\.\S+$/.test(email)) s.email = email.toLowerCase();
      else errors.push({ line, message: `"${email}" isn't a valid email; kept the old one.` });
    }
    s.phone = get(r, "phone") || s.phone;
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
      const outcome = get(r, "outcome").toLowerCase();
      if (outcome && !COMPLETE.has(outcome)) return; // not yet competent, withdrawn, continuing
      addUnit(unit, parseDate(get(r, "completedOn")));
    }
  });
  return { shape, students: [...byId.values()], errors };
}

export interface ExistingStudent {
  id: string;
  studentId: string | null;
  name: string;
  unitsCompleted: string[];
  placementHours: number;
  credentials: { type: string; expiresAt: Date | null; status: string }[];
}

export interface PlannedChange {
  studentId: string;
  name: string;
  kind: "create" | "update" | "unchanged";
  workerId: string | null;
  newUnits: string[];
  placementHours: { from: number; to: number } | null;
  renewals: { type: "FIRST_AID" | "CPR"; completedOn: Date; expiresAt: Date }[];
  data: ImportedStudent;
}

/** Works out what an import would change, without changing anything. */
export function planImport(students: ImportedStudent[], existing: ExistingStudent[], now: Date): PlannedChange[] {
  const byId = new Map(existing.filter((e) => e.studentId).map((e) => [e.studentId!.toUpperCase(), e]));
  return students.map((s) => {
    const e = byId.get(s.studentId);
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
    const kind = !e ? "create" : newUnits.length || placementHours || renewals.length ? "update" : "unchanged";
    return { studentId: s.studentId, name: s.name, kind, workerId: e?.id ?? null, newUnits, placementHours, renewals, data: s };
  });
}
