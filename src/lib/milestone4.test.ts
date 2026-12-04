import { describe, expect, it } from "vitest";
import { SAMPLE_RESULTS_CSV } from "./integrations/sample-import";
import { SAMPLE_CHECKS_CSV } from "./integrations/sample-import";
import { checkTypeFor, parseCheckRecords, planCheckImport } from "./integrations/checks-import";
import { CHECK_RULES, validateCheck } from "./integrations/checks";
import { parseCsv, parseStudentRecords, planImport } from "./integrations/sms-import";
import { credentialDecisionErrors, dueAt, interviewDecisionErrors, queueOrder, slaState } from "./ops";
import { computeOutcomes, outcomesCsv, type OutcomeInputs } from "./outcomes";

const NOW = new Date("2026-12-01T00:00:00Z");
const inDays = (d: number) => new Date(NOW.getTime() + d * 86_400_000);

describe("credential checks", () => {
  it("accepts well-formed numbers and dates", () => {
    expect(validateCheck("AHPRA", { number: "NMW0001234567", expiresAt: inDays(200) }, NOW)).toEqual([]);
    expect(validateCheck("WWCC", { number: "wwc1234567e", expiresAt: inDays(1000) }, NOW)).toEqual([]);
    expect(validateCheck("VISA_WORK_RIGHTS", { number: "1234567890123", expiresAt: inDays(400) }, NOW)).toEqual([]);
  });

  it("catches wrong formats, past dates and impossible expiries", () => {
    expect(validateCheck("AHPRA", { number: "12345", expiresAt: inDays(200) }, NOW)[0]).toMatch(/doesn't look like/);
    expect(validateCheck("WWCC", { number: "WWC1234567X", expiresAt: inDays(200) }, NOW)).toHaveLength(1);
    expect(validateCheck("CPR", { number: "x", expiresAt: inDays(-1) }, NOW)[0]).toMatch(/already passed/);
    expect(validateCheck("CPR", { number: "x", expiresAt: inDays(800) }, NOW)[0]).toMatch(/longer than this check lasts/);
    expect(validateCheck("POLICE_CHECK", { number: "", expiresAt: null }, NOW)).toHaveLength(2);
  });

  it("documents a register or route for every check", () => {
    for (const r of Object.values(CHECK_RULES)) {
      expect(r.steps.length).toBeGreaterThan(0);
      expect(r.apiPath.length).toBeGreaterThan(10);
    }
  });
});

describe("ops queue", () => {
  it("sets turnaround targets and flags overdue work", () => {
    const due = dueAt("CREDENTIAL", NOW);
    expect(due.toISOString()).toBe("2026-12-02T00:00:00.000Z");
    expect(slaState(due, inDays(0.5))).toBe("ok");
    expect(slaState(due, new Date(due.getTime() - 3_600_000))).toBe("due-soon");
    expect(slaState(due, inDays(2))).toBe("overdue");
  });

  it("orders overdue first and puts other people's claimed work last", () => {
    const t = (id: string, d: number, claimedBy: string | null = null) => ({ id, kind: "CREDENTIAL" as const, dueAt: inDays(d), claimedBy });
    expect(queueOrder([t("a", 2), t("b", -1), t("c", -2, "kim"), t("d", 1, "me")], "me").map((x) => x.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("needs evidence before verifying and a reason before rejecting", () => {
    expect(credentialDecisionErrors({ action: "verify", number: "", expiresAt: null, checkedRegister: false }, true, NOW)).toHaveLength(3);
    expect(credentialDecisionErrors({ action: "verify", number: "N1", expiresAt: inDays(10), checkedRegister: true }, true, NOW)).toEqual([]);
    expect(credentialDecisionErrors({ action: "reject", reason: "blurry" }, true, NOW)).toHaveLength(1);
    expect(interviewDecisionErrors({ band: "", note: "" })).toHaveLength(2);
    expect(interviewDecisionErrors({ band: "READY", note: "Called her, answers were sound." })).toEqual([]);
  });
});

describe("student record import", () => {
  it("parses quoted CSV", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\n')).toEqual([["a", "b"], ["x, y", 'say "hi"']]);
  });

  it("reads a student list", () => {
    const r = parseStudentRecords("Student ID,First name,Last name,Email,Units completed,Placement hours\nS2001,Ana,Lopez,ana@example.com,CHCCCS031;CHCAGE011,80\n");
    expect(r.shape).toBe("students");
    expect(r.errors).toEqual([]);
    expect(r.students[0]).toMatchObject({ studentId: "S2001", name: "Ana Lopez", email: "ana@example.com", placementHours: 80 });
    expect([...r.students[0].units]).toEqual(["CHCCCS031", "CHCAGE011"]);
  });

  it("reads a results list, keeping only completed units and refresher dates", () => {
    const csv = ["Client ID,Name,Unit code,Outcome,Completion date", "S1000,Nikos P,CHCDIV002,20,2026-11-01", "S1000,Nikos P,HLTAID009,20,15/11/2026", "S1000,Nikos P,CHCPAL003,70,", "S1000,Nikos P,BAD,20,"].join("\n");
    const r = parseStudentRecords(csv);
    expect(r.shape).toBe("results");
    expect([...r.students[0].units].sort()).toEqual(["CHCDIV002", "HLTAID009"]);
    expect(r.students[0].refreshers.get("CPR")?.toISOString().slice(0, 10)).toBe("2026-11-15");
    expect(r.errors[0].message).toMatch(/isn't a unit code/);
  });

  it("rejects files without the columns it needs", () => {
    expect(parseStudentRecords("Email\nx@y.z").errors[0].message).toMatch(/student ID/);
  });

  it("plans adds only: new students, new units, more hours, newer refreshers", () => {
    const parsed = parseStudentRecords(["Student ID,Name,Unit,Outcome,Completed", "S1,Al,CHCAGE011,20,", "S1,Al,HLTAID009,20,2026-11-20", "S9,New Person,CHCCCS031,20,"].join("\n"));
    const existing = [{ id: "w1", studentId: "S1", name: "Al", unitsCompleted: ["CHCAGE011"], placementHours: 120, credentials: [{ type: "CPR", status: "VERIFIED", expiresAt: inDays(5) }] }];
    const plan = planImport(parsed.students, existing, NOW);
    const al = plan.find((p) => p.studentId === "S1")!;
    expect(al.kind).toBe("update");
    expect(al.newUnits).toEqual(["HLTAID009"]);
    expect(al.renewals[0].expiresAt.toISOString().slice(0, 10)).toBe("2027-11-20");
    expect(plan.find((p) => p.studentId === "S9")!.kind).toBe("create");
    const again = planImport(parsed.students, [{ ...existing[0], unitsCompleted: ["CHCAGE011", "HLTAID009"], credentials: [{ type: "CPR", status: "VERIFIED", expiresAt: inDays(400) }] }], NOW);
    expect(again.find((p) => p.studentId === "S1")!.kind).toBe("unchanged");
  });
});

describe("outcomes", () => {
  const base: OutcomeInputs = {
    workers: [
      { id: "a", studentId: "S1", name: "=Ann", cohort: "Cert III", stage: "ACTIVE", graduatedAt: inDays(-60), readyDone: 8, readyTotal: 8 },
      { id: "b", studentId: "S2", name: "Ben", cohort: "Cert III", stage: "JOB_READY", graduatedAt: inDays(-40), readyDone: 6, readyTotal: 8 },
      { id: "c", studentId: "S3", name: "Cat", cohort: "Cert IV", stage: "ACTIVE", graduatedAt: inDays(-5), readyDone: 8, readyTotal: 8 },
    ],
    shifts: [
      { id: "s1", facilityId: "f", createdAt: inDays(-52), startsAt: inDays(-50), endsAt: inDays(-49.7), status: "BOOKED" },
      { id: "s2", facilityId: "f", createdAt: inDays(-12), startsAt: inDays(-10), endsAt: inDays(-9.7), status: "BOOKED" },
      { id: "s3", facilityId: "f", createdAt: inDays(-6), startsAt: inDays(-5), endsAt: inDays(-4.7), status: "OPEN" },
    ],
    bookings: [
      { shiftId: "s1", workerId: "a", status: "ACCEPTED", respondedAt: inDays(-51) },
      { shiftId: "s2", workerId: "a", status: "ACCEPTED", respondedAt: inDays(-11.5) },
    ],
    credentials: [{ workerId: "a", type: "CPR", status: "VERIFIED", expiresAt: inDays(-1), verifiedBy: null, issuedAt: null }],
    references: [{ status: "SUBMITTED", wouldRehire: "YES" }, { status: "SUBMITTED", wouldRehire: "UNSURE" }],
  };

  it("computes the pilot measures", () => {
    const o = computeOutcomes(base, inDays(-90), NOW, NOW);
    expect(o.posted).toBe(3);
    expect(o.fillRate).toBe(67);
    expect(o.medianHoursToFill).toBe(18);
    expect(o.graduates).toBe(2); // Cat graduated less than 30 days ago
    expect(o.graduateRate30).toBe(50);
    expect(o.medianDaysToFirstShift).toBe(10);
    expect(o.activeWorkers).toBe(1);
    expect(o.repeatRate).toBe(50);
    expect(o.lapsedNow).toBe(1);
    expect(o.rehireRate).toBe(50);
    expect(o.byCohort).toEqual([{ cohort: "Cert III", graduates: 2, withShift30: 1 }]);
  });

  it("exports a spreadsheet-safe CSV", () => {
    const csv = outcomesCsv(computeOutcomes(base, inDays(-90), NOW, NOW));
    expect(csv.split("\r\n")[0]).toMatch(/^Student ID,Name/);
    expect(csv).toContain("'=Ann");
  });
});

describe("sample import file", () => {
  it("reads the sample the RTO can try", () => {
    const r = parseStudentRecords(SAMPLE_RESULTS_CSV);
    expect(r.shape).toBe("results");
    expect(r.students.map((s) => s.studentId)).toEqual(["S1009", "S1010", "S1013", "S1000", "S1014"]);
    expect(r.errors.map((e) => e.line)).toEqual([10]);
    const ana = r.students.find((s) => s.studentId === "S1013")!;
    expect([...ana.refreshers.keys()].sort()).toEqual(["CPR", "FIRST_AID"]);
    expect(r.students.find((s) => s.studentId === "S1009")!.units).toEqual(new Set(["CHCCCS038", "CHCCOM005"]));
  });
});

describe("check records from the in-house system", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  it("reads the sample and maps check names", () => {
    const r = parseCheckRecords(SAMPLE_CHECKS_CSV);
    expect(r.records.map((x) => x.type)).toEqual([
      "NDIS_SCREENING", "POLICE_CHECK", "FLU_VACCINE", "MANUAL_HANDLING", "FIRST_AID", "NDIS_SCREENING", "CPR", "NDIS_SCREENING",
    ]);
    expect(r.untracked).toEqual([{ name: "COVID-19 vaccination", rows: 1 }]);
    expect(r.records[0].number).toBe("1-JT48213");
    expect(checkTypeFor("HLTAID009 Provide CPR")).toBe("CPR");
  });

  it("trusts RTO courses, sends clearances to ops, and never duplicates", () => {
    const { records } = parseCheckRecords(SAMPLE_CHECKS_CSV);
    const workers = [
      { id: "j", studentId: "S1009", name: "Josh", unitsCompleted: [], credentials: [] },
      { id: "g", studentId: "S1010", name: "Grace", unitsCompleted: [], credentials: [{ type: "FIRST_AID", status: "VERIFIED", number: null, expiresAt: new Date("2028-01-01") }] },
      { id: "s", studentId: "S1011", name: "Sione", unitsCompleted: [], credentials: [{ type: "NDIS_SCREENING", status: "PENDING", number: "1-ST90021", expiresAt: null }] },
      { id: "n", studentId: "S1000", name: "Nikos", unitsCompleted: ["HLTWHS005"], credentials: [] },
    ];
    expect(planCheckImport(records, workers, now).map((p) => `${p.record.studentId}:${p.action}`)).toEqual([
      "S1009:add-pending", "S1009:add-pending", "S1009:add-verified", "S1009:add-unit",
      "S1010:add-verified", "S1011:have-it", "S1000:expired", "S1099:no-student",
    ]);
  });

  it("rejects files without the columns it needs", () => {
    expect(parseCheckRecords("Expiry\n01/01/2027").errors[0].message).toMatch(/student ID, email or name/);
    expect(parseCheckRecords("Student ID,Expiry\nS1,01/01/2027").errors[0].message).toMatch(/which check/);
  });
});
