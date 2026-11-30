import { describe, expect, it } from "vitest";
import { checkEligibility, fortnightsTouching, mondayOnOrBefore, readiness, expiringSoon, type CredentialLike, type WorkerLike, type ShiftLike } from "./compliance";
import { shortlist, type MatchWorker, type MatchShift } from "./matching";

const d = (s: string) => new Date(s);
const far = d("2030-01-01T00:00:00Z");
const v = (type: CredentialLike["type"], expiresAt: Date | null = far): CredentialLike => ({ type, status: "VERIFIED", expiresAt });

const baseCreds = [v("FIRST_AID"), v("CPR"), v("CODE_OF_CONDUCT"), v("NDIS_SCREENING")];

function worker(over: Partial<WorkerLike> = {}): WorkerLike {
  return { id: "w1", visaType: "CITIZEN", qualifiedRoles: ["PERSONAL_CARE", "DISABILITY_SUPPORT"], credentials: baseCreds, acceptedShifts: [], ...over };
}

// Tue 8 Dec 2026, 7am to 3pm Sydney (AEDT = UTC+11)
const shift: ShiftLike = { role: "PERSONAL_CARE", setting: "AGED_CARE", startsAt: d("2026-12-07T20:00:00Z"), endsAt: d("2026-12-08T04:00:00Z"), involvesChildren: false };

const codes = (w: WorkerLike, s: ShiftLike = shift) => checkEligibility(w, s).map((b) => b.code);

describe("credential rules", () => {
  it("a fully compliant worker is eligible", () => {
    expect(codes(worker())).toEqual([]);
  });

  it("aged care accepts a police check in place of NDIS screening", () => {
    const creds = [v("FIRST_AID"), v("CPR"), v("CODE_OF_CONDUCT"), v("POLICE_CHECK")];
    expect(codes(worker({ credentials: creds }))).toEqual([]);
  });

  it("NDIS shifts require NDIS screening; a police check is not enough", () => {
    const creds = [v("FIRST_AID"), v("CPR"), v("CODE_OF_CONDUCT"), v("POLICE_CHECK")];
    expect(codes(worker({ credentials: creds }), { ...shift, role: "DISABILITY_SUPPORT", setting: "NDIS" })).toContain("CRED_NDIS_SCREENING");
  });

  it("shifts with children require a WWCC", () => {
    expect(codes(worker(), { ...shift, involvesChildren: true })).toContain("CRED_WWCC");
    expect(codes(worker({ credentials: [...baseCreds, v("WWCC")] }), { ...shift, involvesChildren: true })).toEqual([]);
  });

  it("nursing shifts require AHPRA registration", () => {
    const w = worker({ qualifiedRoles: ["ENROLLED_NURSE"] });
    expect(codes(w, { ...shift, role: "ENROLLED_NURSE" })).toEqual(["CRED_AHPRA"]);
  });

  it("a credential expiring before the shift ends blocks the booking", () => {
    const creds = [v("FIRST_AID"), v("CPR", d("2026-12-08T01:00:00Z")), v("CODE_OF_CONDUCT"), v("NDIS_SCREENING")];
    const b = checkEligibility(worker({ credentials: creds }), shift);
    expect(b.map((x) => x.code)).toEqual(["CRED_CPR"]);
    expect(b[0].message).toMatch(/expires before the shift ends/);
  });

  it("pending and rejected credentials do not count", () => {
    const creds: CredentialLike[] = [v("FIRST_AID"), { type: "CPR", status: "PENDING", expiresAt: far }, v("CODE_OF_CONDUCT"), { type: "NDIS_SCREENING", status: "REJECTED", expiresAt: far }];
    expect(codes(worker({ credentials: creds }))).toEqual(["CRED_CPR", "CRED_POLICE_CHECK"]);
  });

  it("a worker must be qualified for the role", () => {
    expect(codes(worker({ qualifiedRoles: ["DISABILITY_SUPPORT"] }))).toEqual(["NOT_QUALIFIED"]);
  });

  it("visa holders need verified work rights", () => {
    expect(codes(worker({ visaType: "STUDENT" }))).toContain("CRED_VISA_WORK_RIGHTS");
  });

  it("blocks overlapping bookings", () => {
    const w = worker({ acceptedShifts: [{ startsAt: d("2026-12-08T02:00:00Z"), endsAt: d("2026-12-08T06:00:00Z") }] });
    expect(codes(w)).toEqual(["CLASH"]);
  });
});

describe("student visa 48 hour fortnight cap", () => {
  const student = (hoursBooked: number, extra: Partial<WorkerLike> = {}) => {
    // book back-to-back 8h shifts earlier in the same fortnight (fortnight starts Mon 30 Nov 2026)
    const shifts = [];
    let left = hoursBooked;
    let t = d("2026-11-29T22:00:00Z").getTime(); // Mon 30 Nov 9am Sydney
    while (left > 0) {
      const h = Math.min(8, left);
      shifts.push({ startsAt: new Date(t), endsAt: new Date(t + h * 3_600_000) });
      t += 24 * 3_600_000;
      left -= h;
    }
    return worker({ visaType: "STUDENT", credentials: [...baseCreds, v("VISA_WORK_RIGHTS")], acceptedShifts: shifts, ...extra });
  };

  it("checks every Monday-start fortnight the shift falls in, in Sydney time", () => {
    const f = fortnightsTouching(shift.startsAt, shift.endsAt).map((x) => x.start.toISOString());
    expect(f).toEqual(["2026-11-29T13:00:00.000Z", "2026-12-06T13:00:00.000Z"]);
  });

  it("handles the daylight saving change", () => {
    // DST ends Sun 4 Apr 2027; Monday 5 Apr starts at 00:00 AEST (UTC+10)
    expect(mondayOnOrBefore(d("2027-04-07T00:00:00Z")).toISOString()).toBe("2027-04-04T14:00:00.000Z");
  });

  it("counts hours from the previous week too (rolling windows)", () => {
    // 41h in the week before, 8h this shift: the window starting Mon 30 Nov holds both
    expect(codes(student(41))).toEqual(["VISA_HOURS_CAP"]);
  });

  it("allows a shift that lands exactly on 48 hours", () => {
    expect(codes(student(40))).toEqual([]);
  });

  it("blocks a shift that would go over 48 hours", () => {
    const b = checkEligibility(student(41), shift);
    expect(b.map((x) => x.code)).toEqual(["VISA_HOURS_CAP"]);
    expect(b[0].message).toMatch(/41h of 48 hours used/);
  });

  it("does not cap during a scheduled course break", () => {
    const w = student(48, { breakStart: d("2026-11-20T00:00:00Z"), breakEnd: d("2027-02-01T00:00:00Z") });
    expect(codes(w)).toEqual([]);
  });

  it("hours from the previous fortnight do not count", () => {
    const w = worker({
      visaType: "STUDENT",
      credentials: [...baseCreds, v("VISA_WORK_RIGHTS")],
      acceptedShifts: [{ startsAt: d("2026-11-25T00:00:00Z"), endsAt: d("2026-11-27T00:00:00Z") }],
    });
    expect(codes(w)).toEqual([]);
  });

  it("citizens are not capped", () => {
    expect(codes(worker({ acceptedShifts: [{ startsAt: d("2026-11-30T00:00:00Z"), endsAt: d("2026-12-03T00:00:00Z") }] }))).toEqual([]);
  });
});

describe("readiness and expiry", () => {
  const now = d("2026-12-01T00:00:00Z");
  it("lists what a student still needs", () => {
    const items = readiness({ ...worker({ credentials: [v("FIRST_AID")] }), interviewDone: false, videoIntroDone: false, placementHours: 80 }, now);
    const missing = items.filter((i) => !i.done).map((i) => i.key);
    expect(missing).toEqual(["NDIS_SCREENING", "POLICE_CHECK", "CPR", "CODE_OF_CONDUCT", "PLACEMENT", "INTERVIEW", "VIDEO"]);
  });

  it("finds credentials expiring within 60 days", () => {
    const soon = v("CPR", d("2027-01-15T00:00:00Z"));
    expect(expiringSoon([soon, v("FIRST_AID")], now)).toEqual([soon]);
  });
});

describe("shortlist", () => {
  const facility = { lat: -33.815, lng: 151.0 }; // Parramatta
  const mshift: MatchShift = { ...shift, ...facility, skills: ["dementia-care"], language: "Greek" };
  const mw = (id: string, over: Partial<MatchWorker> = {}): MatchWorker => ({
    ...worker({ id }),
    name: id,
    lat: -33.82,
    lng: 151.01,
    languages: [],
    skills: [],
    unitsCompleted: [],
    priorShiftsHere: 0,
    totalShifts: 10,
    isFavourite: false,
    graduatedAt: null,
    ...over,
  });

  it("excludes non-compliant workers and explains why", () => {
    const { matches, excluded } = shortlist([mw("ok"), mw("lapsed", { credentials: [v("FIRST_AID")] })], mshift, d("2026-12-01T00:00:00Z"));
    expect(matches.map((m) => m.workerId)).toEqual(["ok"]);
    expect(excluded[0].workerId).toBe("lapsed");
    expect(excluded[0].blockers.length).toBeGreaterThan(0);
  });

  it("ranks trainer-verified skill, familiarity and language higher", () => {
    const strong = mw("strong", {
      skills: [{ skill: "dementia-care", label: "Dementia care", trainerName: "J. Nguyen" }],
      priorShiftsHere: 2,
      languages: ["Greek"],
    });
    const { matches } = shortlist([mw("plain"), strong], mshift, d("2026-12-01T00:00:00Z"));
    expect(matches[0].workerId).toBe("strong");
    expect(matches[0].reasons).toContain("Speaks Greek");
    expect(matches[0].reasons.some((r) => r.includes("verified by trainer J. Nguyen"))).toBe(true);
  });

  it("language never excludes anyone", () => {
    const { matches } = shortlist([mw("no-greek")], mshift, d("2026-12-01T00:00:00Z"));
    expect(matches).toHaveLength(1);
  });
});
