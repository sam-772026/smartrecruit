import { describe, expect, it } from "vitest";
import { isEmptyPlan, planSampleClear, sampleDataAllowed, SAMPLE_ACTOR, SAMPLE_REFRESHER_LOCATION, type Snapshot } from "./sample-data";

const base = (): Snapshot => ({
  workers: [
    { id: "w-nikos", name: "Nikos Papadopoulos", email: "nikos@example.com", cohortId: "c3", importTouched: false },
    { id: "w-priya", name: "Priya Sharma", email: "priya@example.com", cohortId: "c3", importTouched: false },
    { id: "w-real", name: "Jordan Lee", email: "jordan@student.example.edu.au", cohortId: null, importTouched: true },
  ],
  facilities: [{ id: "f-banksia", name: "Banksia Gardens Aged Care" }, { id: "f-real", name: "Real Care Home" }],
  shifts: [
    { id: "s-sample", facilityId: "f-banksia", bookings: [{ id: "b1", workerId: "w-nikos" }] },
    { id: "s-real", facilityId: "f-real", bookings: [{ id: "b2", workerId: "w-priya" }, { id: "b3", workerId: "w-real" }] },
  ],
  bookings: [
    { id: "b1", workerId: "w-nikos", shiftId: "s-sample" },
    { id: "b2", workerId: "w-priya", shiftId: "s-real" },
    { id: "b3", workerId: "w-real", shiftId: "s-real" },
  ],
  favourites: [{ facilityId: "f-banksia", workerId: "w-real" }, { facilityId: "f-real", workerId: "w-real" }],
  references: [{ id: "r1", workerId: "w-real", facilityId: "f-banksia" }, { id: "r2", workerId: "w-real", facilityId: "f-real" }],
  notifications: [
    { id: "n1", workerId: "w-real", link: "/worker?shift=s-sample", dedupeKey: "shift:s-sample:w-real" },
    { id: "n2", workerId: "w-real", link: "/worker?shift=s-real", dedupeKey: "shift:s-real:w-real" },
  ],
  cohorts: [
    { id: "c3", course: "CHC33021 Certificate III in Individual Support", intake: "2026 T2", breakStart: new Date() },
    { id: "c4", course: "CHC43121 Certificate IV in Disability Support", intake: "2026 T1", breakStart: null },
  ],
  refreshers: [
    { id: "rs1", location: SAMPLE_REFRESHER_LOCATION, bookingWorkerIds: ["w-priya"] },
    { id: "rs2", location: SAMPLE_REFRESHER_LOCATION, bookingWorkerIds: ["w-real"] },
    { id: "rs3", location: "Blacktown campus", bookingWorkerIds: [] },
  ],
  hiringRoles: [
    { id: "hr1", title: "Office administrator", createdBy: SAMPLE_ACTOR, candidates: [{ id: "c1", invitedBy: SAMPLE_ACTOR }] },
    { id: "hr2", title: "Office administrator", createdBy: SAMPLE_ACTOR, candidates: [{ id: "c2", invitedBy: SAMPLE_ACTOR }, { id: "c3", invitedBy: "staff:sam" }] },
    { id: "hr3", title: "Trainer", createdBy: "staff:sam", candidates: [{ id: "c5", invitedBy: SAMPLE_ACTOR }] },
  ],
});

describe("clearing sample data from the live site", () => {
  it("removes only the sample people and keeps real students", () => {
    const p = planSampleClear(base());
    expect(p.workerIds.sort()).toEqual(["w-nikos", "w-priya"]);
    expect(p.workerIds).not.toContain("w-real");
  });

  it("needs both the sample email and the sample name", () => {
    const s = base();
    s.workers[0].name = "Nikos Real-Person";
    expect(planSampleClear(s).workerIds).toEqual(["w-priya"]);
  });

  it("leaves a sample person alone if an import added real records to them", () => {
    const s = base();
    s.workers[1].importTouched = true;
    const p = planSampleClear(s);
    expect(p.workerIds).toEqual(["w-nikos"]);
    expect(p.keptWorkers).toEqual(["Priya Sharma"]);
  });

  it("removes sample facilities and their shifts, and tidies links from real records", () => {
    const p = planSampleClear(base());
    expect(p.facilityIds).toEqual(["f-banksia"]);
    expect(p.shiftIds).toEqual(["s-sample"]);
    expect(p.bookingIds).toEqual(["b2"]); // a sample worker's booking on a real shift
    expect(p.favourites).toEqual([{ facilityId: "f-banksia", workerId: "w-real" }]);
    expect(p.referenceUnlinkIds).toEqual(["r1"]);
    expect(p.notificationIds).toEqual(["n1"]);
  });

  it("keeps a sample cohort real students were imported into, and clears its made-up break", () => {
    const s = base();
    s.workers[2].cohortId = "c3";
    const p = planSampleClear(s);
    expect(p.cohortIds).toEqual(["c4"]);
    expect(p.cohortBreakClearIds).toEqual(["c3"]);
    expect(p.keptCohorts[0]).toContain("CHC33021");
  });

  it("removes sample cohorts nobody real is in", () => {
    expect(planSampleClear(base()).cohortIds.sort()).toEqual(["c3", "c4"]);
  });

  it("keeps refresher sessions a real person booked, and sessions the RTO added", () => {
    expect(planSampleClear(base()).refresherIds).toEqual(["rs1"]);
  });

  it("removes sample candidates but keeps real candidates and roles staff made", () => {
    const p = planSampleClear(base());
    expect(p.candidateIds.sort()).toEqual(["c1", "c2"]);
    expect(p.roleIds).toEqual(["hr1"]);
  });

  it("finds nothing to do on a database without sample data", () => {
    const s = base();
    s.workers = [s.workers[2]];
    s.facilities = [s.facilities[1]];
    s.shifts = [s.shifts[1]];
    s.bookings = [s.bookings[2]];
    s.favourites = [s.favourites[1]];
    s.references = [s.references[1]];
    s.notifications = [s.notifications[1]];
    s.cohorts = [];
    s.refreshers = [s.refreshers[2]];
    s.hiringRoles = [];
    expect(isEmptyPlan(planSampleClear(s))).toBe(true);
  });
});

describe("loading sample data", () => {
  it("is refused on a live server, allowed on the demo site and on a developer's computer", () => {
    expect(sampleDataAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(sampleDataAllowed({ NODE_ENV: "production", SAMPLE_DATA: "yes" })).toBe(true);
    expect(sampleDataAllowed({ NODE_ENV: "development" })).toBe(true);
    expect(sampleDataAllowed({})).toBe(true);
  });
});
