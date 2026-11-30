import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS as S, nextTier, priceFor, recommend, settingsErrors, shiftsInWindow, tierFor, type CourseLike } from "./upskill";

const now = new Date("2026-11-30T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

const course = (o: Partial<CourseLike> & Pick<CourseLike, "id" | "kind">): CourseLike => ({
  title: o.id, unitCode: null, credentialType: null, skill: null, priceCents: 2900, durationLabel: "1 hour", description: "", ...o,
});

describe("active tiers", () => {
  it("counts only finished shifts inside the window", () => {
    const ends = [daysAgo(1), daysAgo(29), daysAgo(31), new Date(now.getTime() + 3_600_000)];
    expect(shiftsInWindow(ends, now, 30)).toBe(2);
  });
  it("maps shifts to tiers with the default thresholds", () => {
    expect([0, 1, 3, 4, 9, 10, 25].map((n) => tierFor(n, S))).toEqual([0, 1, 1, 2, 2, 3, 3]);
    expect(nextTier(2, S)).toEqual({ tier: 2, needed: 2 });
    expect(nextTier(12, S)).toBeNull();
  });
  it("validates settings", () => {
    expect(settingsErrors(S)).toEqual([]);
    expect(settingsErrors({ ...S, tier2Shifts: 1 })).toContain("Regular must need more shifts than Active.");
    expect(settingsErrors({ ...S, windowDays: 3, tier3DiscountPct: 120 })).toHaveLength(2);
  });
});

describe("pricing", () => {
  it("makes refreshers free from tier 1 and CPD from tier 2", () => {
    const ref = { kind: "REFRESHER" as const, priceCents: 6500 };
    expect(priceFor(ref, 0, 0, S)).toMatchObject({ cents: 6500, label: "$65", unlock: "Work 1 more shift in 30 days to get this free" });
    expect(priceFor(ref, 1, 1, S).label).toBe("Free");
    const cpd = { kind: "CPD" as const, priceCents: 2900 };
    expect(priceFor(cpd, 1, 2, S)).toMatchObject({ cents: 2900, unlock: "Work 2 more shifts in 30 days to get this free" });
    expect(priceFor(cpd, 2, 4, S).cents).toBe(0);
  });
  it("discounts accredited units only at tier 3", () => {
    const acc = { kind: "ACCREDITED" as const, priceCents: 39000 };
    expect(priceFor(acc, 2, 5, S)).toMatchObject({ cents: 39000, unlock: "Work 5 more shifts in 30 days for 20% off" });
    expect(priceFor(acc, 3, 10, S)).toMatchObject({ cents: 31200, label: "$312 (20% off)" });
    expect(priceFor(acc, 3, 10, { ...S, tier3DiscountPct: 0 })).toMatchObject({ cents: 39000, unlock: null });
  });
});

describe("recommendations", () => {
  const courses = [
    course({ id: "cpr", kind: "REFRESHER", credentialType: "CPR" }),
    course({ id: "dem-cpd", kind: "CPD", skill: "dementia-care" }),
    course({ id: "dem-acc", kind: "ACCREDITED", skill: "dementia-care", unitCode: "CHCAGE011" }),
    course({ id: "pal-acc", kind: "ACCREDITED", skill: "palliative-care", unitCode: "CHCPAL003" }),
    course({ id: "peg", kind: "CPD", skill: "peg-feeding" }),
  ];
  const labels = { "dementia-care": "Dementia care", "palliative-care": "Palliative care", "peg-feeding": "PEG feeding" };
  const base = { renewals: [], skills: [], unitsCompleted: [], demandedSkills: {}, enrolledCourseIds: [] };

  it("puts an expiring credential first, then skills shifts want", () => {
    const r = recommend(courses, { ...base, renewals: [{ type: "CPR", daysLeft: 12 }], demandedSkills: { "dementia-care": 3, "peg-feeding": 1 } }, labels);
    expect(r.map((x) => x.course.id)).toEqual(["cpr", "dem-cpd", "peg"]);
    expect(r[0].reason).toBe("Yours expires in 12 days");
    expect(r[1].reason).toBe("3 open shifts ask for dementia care");
  });
  it("skips skills the worker has, units done and courses already taken", () => {
    const r = recommend(courses, { ...base, skills: ["dementia-care"], unitsCompleted: ["CHCPAL003"], enrolledCourseIds: ["peg"], demandedSkills: { "dementia-care": 3, "palliative-care": 2, "peg-feeding": 1 } }, labels);
    expect(r).toEqual([]);
  });
});
