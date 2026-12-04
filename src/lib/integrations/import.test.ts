import { describe, expect, it } from "vitest";
import { detectColumns, normaliseHeader, parseDate, problemsCsv, rememberedOverrides } from "./csv-columns";
import { CHECK_FIELDS, nameKey, parseCheckRecords, planCheckImport } from "./checks-import";
import { IMPORT_TEMPLATES } from "./import-templates";
import { STUDENT_FIELDS, isCompleteOutcome, parseCsv, parseStudentRecords, planImport } from "./sms-import";

const NOW = new Date("2026-12-04T00:00:00Z");
const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

describe("finding columns", () => {
  it("ignores case, spacing and punctuation", () => {
    expect(normaliseHeader("Client_ID #")).toBe("client id");
    const col = detectColumns(["CLIENT CODE", "Given Name", "Surname", "Unit Identifier", "Outcome Code", "Activity End Date"], STUDENT_FIELDS);
    expect(col).toMatchObject({ studentId: 0, firstName: 1, lastName: 2, unit: 3, outcome: 4, completedOn: 5 });
  });

  it("prefers the more specific name, whatever the column order", () => {
    expect(detectColumns(["USI", "ID", "Student ID"], STUDENT_FIELDS).studentId).toBe(2);
  });

  it("matches a header that contains a known two-word name", () => {
    expect(detectColumns(["VETtrak Student ID", "Learner Full Name"], STUDENT_FIELDS)).toMatchObject({ studentId: 0 });
    expect(detectColumns(["Ref", "Item", "Date of expiry date"], CHECK_FIELDS)).toMatchObject({ number: 0, check: 1, expiresOn: 2 });
  });

  it("lets a person pick or drop columns", () => {
    const csv = "Code,Learner,Qual\nS1,Ana Lopez,CHC33021\n";
    const auto = parseStudentRecords(csv);
    expect(auto.missing).toEqual(["studentId", "name"]);
    expect(auto.students).toEqual([]);
    const picked = parseStudentRecords(csv, { studentId: 0, name: 1, course: 2 });
    expect(picked.missing).toEqual([]);
    expect(picked.students[0]).toMatchObject({ studentId: "S1", name: "Ana Lopez", course: "CHC33021" });
    expect(parseStudentRecords("Student ID,Name,Email\nS1,Al,a@b.co\n", { email: -1 }).students[0].email).toBeNull();
  });

  it("reuses remembered choices when the same column names come back", () => {
    expect(rememberedOverrides(["Code", "Learner"], { "code": "studentId", learner: "name", gone: "email", Code: "nonsense" }, STUDENT_FIELDS)).toEqual({ studentId: 0, name: 1 });
  });
});

describe("reading exports", () => {
  it("reads tab and semicolon separated files", () => {
    expect(parseCsv("a\tb\n1\t2,5\n")).toEqual([["a", "b"], ["1", "2,5"]]);
    expect(parseCsv("a;b\n1;2\n")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("reads the date formats Australian systems produce", () => {
    for (const v of ["25/11/2026", "25-11-2026", "25.11.2026", "25/11/26", "2026-11-25", "2026-11-25T00:00:00Z", "25-Nov-2026", "25 November 2026", "25/11/2026 9:30 AM", "25/11/2026 00:00:00"]) {
      expect(day(parseDate(v)), v).toBe("2026-11-25");
    }
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("11/25/2026")).toBeNull();
    expect(parseDate("soon")).toBeNull();
  });

  it("understands outcomes written as codes or words", () => {
    for (const o of ["20", "20 - Competency achieved/pass", "51", "60", "Competent", "Competency achieved", "Credit transfer", "RPL granted", ""]) expect(isCompleteOutcome(o), o).toBe(true);
    for (const o of ["70", "70 - Continuing enrolment", "40", "Not yet competent", "Withdrawn", "52"]) expect(isCompleteOutcome(o), o).toBe(false);
  });
});

describe("matching students without duplicates", () => {
  it("links a student who already signed up with the same email instead of making a second account", () => {
    const parsed = parseStudentRecords("Student ID,Name,Email,Unit,Outcome\nS7,Mia Chen,MIA@example.com,CHCCCS031,20\n");
    const plan = planImport(parsed.students, [{ id: "w", studentId: null, email: "mia@example.com", name: "Mia", unitsCompleted: [], placementHours: 0, credentials: [] }], NOW);
    expect(plan[0]).toMatchObject({ kind: "update", workerId: "w", linkByEmail: true, newUnits: ["CHCCCS031"] });
    // Re-importing after the link: matched by ID, nothing to do.
    const again = planImport(parsed.students, [{ id: "w", studentId: "S7", email: "mia@example.com", name: "Mia", unitsCompleted: ["CHCCCS031"], placementHours: 0, credentials: [] }], NOW);
    expect(again[0]).toMatchObject({ kind: "unchanged", linkByEmail: false });
  });

  const workers = [
    { id: "a", studentId: "S1", email: "ana@example.com", name: "Ana Lopez", unitsCompleted: [], credentials: [] },
    { id: "b", studentId: "S2", email: "ben@example.com", name: "Ben Ho", unitsCompleted: [], credentials: [] },
    { id: "c1", studentId: "S3", email: "c1@example.com", name: "Chris Lee", unitsCompleted: [], credentials: [] },
    { id: "c2", studentId: "S4", email: "c2@example.com", name: "Chris Lee", unitsCompleted: [], credentials: [] },
  ];

  it("matches checks by student ID, then email, then a unique name", () => {
    const csv = [
      "Person,E-mail,Student,Check type,Expiry date",
      "S1,,,First aid,01/01/2029",
      "X99,BEN@example.com,,First aid,01/01/2029",
      ",,\"Lopez, Ana\",CPR,01/01/2027",
      ",,Chris Lee,CPR,01/01/2027",
      ",,Nobody Here,CPR,01/01/2027",
    ].join("\n");
    const parsed = parseCheckRecords(csv, { studentId: 0 });
    expect(parsed.missing).toEqual([]);
    const plan = planCheckImport(parsed.records, workers, NOW);
    expect(plan.map((p) => [p.workerId, p.matchedBy, p.action])).toEqual([
      ["a", "id", "add-verified"],
      ["b", "email", "add-verified"],
      ["a", "name", "add-verified"],
      [null, null, "no-student"],
      [null, null, "no-student"],
    ]);
    expect(plan[3].note).toMatch(/2 students are called Chris Lee/);
    expect(nameKey("  LOPEZ,  ana ")).toBe("ana lopez");
  });

  it("never adds the same check twice from one file", () => {
    const csv = ["Student ID,Check,Reference,Expiry", "S1,NDIS Worker Screening,1-AB,01/01/2031", "S1,NDIS screening,1-AB,01/01/2031", "S1,Manual handling,,", "S1,Manual handling (HLTWHS005),,"].join("\n");
    const plan = planCheckImport(parseCheckRecords(csv).records, workers, NOW);
    expect(plan.map((p) => p.action)).toEqual(["add-pending", "have-it", "add-unit", "have-it"]);
  });

  it("asks for a column that says who the check belongs to", () => {
    const r = parseCheckRecords("Check,Expiry\nCPR,01/01/2027\n");
    expect(r.missing).toEqual(["studentId"]);
    expect(r.headers).toEqual(["Check", "Expiry"]);
  });
});

describe("templates and error report", () => {
  it("every template reads cleanly", () => {
    const results = parseStudentRecords(IMPORT_TEMPLATES["vettrak-results"].csv);
    expect(results).toMatchObject({ shape: "results", errors: [], missing: [] });
    expect([...results.students[0].units]).toEqual(["CHCCCS031", "HLTAID011"]);
    const list = parseStudentRecords(IMPORT_TEMPLATES["student-list"].csv);
    expect(list).toMatchObject({ shape: "students", errors: [], missing: [] });
    expect(list.students).toHaveLength(2);
    const checks = parseCheckRecords(IMPORT_TEMPLATES.checks.csv);
    expect(checks).toMatchObject({ errors: [], untracked: [], missing: [] });
    expect(checks.records.map((r) => r.type)).toEqual(["NDIS_SCREENING", "FIRST_AID", "CPR", "MANUAL_HANDLING", "FLU_VACCINE"]);
    expect(Object.keys(checks.columns).sort()).toEqual(["check", "email", "expiresOn", "issuedOn", "name", "number", "studentId"]);
  });

  it("writes a spreadsheet-safe problem report", () => {
    expect(problemsCsv([{ line: 3, message: '=cmd "x", y' }])).toBe(`Line in your file,Problem\r\n3,"'=cmd ""x"", y"\r\n`);
  });
});

describe("dates of birth for sign-up", () => {
  const now = new Date("2026-12-04T00:00:00Z");
  it("reads the date of birth column and adds it to records that don't have one", () => {
    const parsed = parseStudentRecords("Client ID,Given name,Surname,Date of birth,Units completed\nS1,Al,Bo,15/03/2001,\nS2,Cy,Di,not a date,\n");
    expect(parsed.students[0].dateOfBirth?.toISOString().slice(0, 10)).toBe("2001-03-15");
    expect(parsed.students[1].dateOfBirth).toBeNull();
    expect(parsed.errors.some((e) => /Date of birth/.test(e.message))).toBe(true);
    const base = { name: "Al Bo", unitsCompleted: [], placementHours: 0, credentials: [] };
    const [add] = planImport(parsed.students.slice(0, 1), [{ ...base, id: "w1", studentId: "S1", dateOfBirth: null }], now);
    expect(add).toMatchObject({ kind: "update", addBirthDate: true });
    const [keep] = planImport(parsed.students.slice(0, 1), [{ ...base, id: "w1", studentId: "S1", dateOfBirth: new Date(Date.UTC(2001, 0, 1)) }], now);
    expect(keep).toMatchObject({ kind: "unchanged", addBirthDate: false }); // a saved date is never changed by an import
  });
});
