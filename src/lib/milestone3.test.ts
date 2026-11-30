import { describe, expect, it } from "vitest";
import { alertStage, dueAlerts, refresherBlocker, renewedExpiry, type AlertCredential, type SessionLike } from "./alerts";
import { checkBadge, unitForSkill } from "./badges";
import { expiringSoon } from "./compliance";
import { languageAndCulture, scoreWorker, type MatchShift, type MatchWorker } from "./matching";
import { ReferenceForm, averageRating, linkState, referenceReasons } from "./references";

const NOW = new Date("2026-12-01T00:00:00Z");
const inDays = (d: number) => new Date(NOW.getTime() + d * 86_400_000);

describe("expiry alerts", () => {
  it("puts a credential in the right reminder stage", () => {
    expect(alertStage(inDays(90), NOW)).toBeNull();
    expect(alertStage(inDays(60), NOW)).toBe(60);
    expect(alertStage(inDays(31), NOW)).toBe(60);
    expect(alertStage(inDays(30), NOW)).toBe(30);
    expect(alertStage(inDays(9), NOW)).toBe(30);
    expect(alertStage(inDays(7), NOW)).toBe(7);
    expect(alertStage(new Date(NOW.getTime() + 3_600_000), NOW)).toBe(7);
    expect(alertStage(NOW, NOW)).toBe(0);
    expect(alertStage(inDays(-3), NOW)).toBe(0);
  });

  const cred = (id: string, expires: Date, over: Partial<AlertCredential> = {}): AlertCredential => ({
    id, workerId: "w1", type: "CPR", status: "VERIFIED", expiresAt: expires, ...over,
  });

  it("sends each stage once and only the current stage", () => {
    const creds = [cred("c1", inDays(9))];
    const first = dueAlerts(creds, NOW, new Set());
    expect(first.map((a) => a.dedupeKey)).toEqual(["expiry:c1:30"]);
    expect(first[0].title).toBe("CPR expires in 9 days");
    expect(dueAlerts(creds, NOW, new Set(["expiry:c1:30"]))).toEqual([]);
  });

  it("skips pending, undated, replaced and long-lapsed credentials", () => {
    const creds = [
      cred("pending", inDays(5), { status: "PENDING" }),
      cred("undated", null as unknown as Date, { expiresAt: null }),
      cred("old", inDays(5)),
      cred("new", inDays(365)),
      cred("ancient", inDays(-40), { workerId: "w2" }),
    ];
    expect(dueAlerts(creds, NOW, new Set())).toEqual([]);
  });

  it("holds reminders while a refresher is booked, but still says when it has lapsed", () => {
    const booked = () => true;
    expect(dueAlerts([cred("c1", inDays(20))], NOW, new Set(), booked)).toEqual([]);
    const lapsed = dueAlerts([cred("c1", inDays(-1))], NOW, new Set(), booked);
    expect(lapsed[0].stage).toBe(0);
    expect(lapsed[0].title).toBe("CPR has expired");
  });
});

describe("expiring soon", () => {
  it("drops a credential once it has been renewed", () => {
    const old = { type: "CPR" as const, status: "VERIFIED" as const, expiresAt: inDays(9) };
    expect(expiringSoon([old], NOW)).toEqual([old]);
    expect(expiringSoon([old, { ...old, expiresAt: inDays(370) }], NOW)).toEqual([]);
  });
});

describe("refresher sessions", () => {
  const s1: SessionLike = { id: "s1", credentialType: "CPR", startsAt: inDays(5), capacity: 2 };
  const s2: SessionLike = { id: "s2", credentialType: "CPR", startsAt: inDays(12), capacity: 10 };
  const fa: SessionLike = { id: "fa", credentialType: "FIRST_AID", startsAt: inDays(5), capacity: 10 };
  const sessions = [s1, s2, fa];

  it("allows a booking with a seat free", () => {
    expect(refresherBlocker(s1, "w1", [], sessions, NOW)).toBeNull();
  });

  it("blocks full, past, duplicate and non-renewable sessions", () => {
    const full = [{ sessionId: "s1", workerId: "a", status: "BOOKED" as const }, { sessionId: "s1", workerId: "b", status: "BOOKED" as const }];
    expect(refresherBlocker(s1, "w1", full, sessions, NOW)).toMatch(/full/);
    expect(refresherBlocker({ ...s1, startsAt: inDays(-1) }, "w1", [], sessions, NOW)).toMatch(/started/);
    expect(refresherBlocker(s2, "w1", [{ sessionId: "s1", workerId: "w1", status: "BOOKED" }], sessions, NOW)).toMatch(/already booked/);
    expect(refresherBlocker(fa, "w1", [{ sessionId: "s1", workerId: "w1", status: "BOOKED" }], sessions, NOW)).toBeNull();
    expect(refresherBlocker({ ...s1, credentialType: "POLICE_CHECK" }, "w1", [], sessions, NOW)).toMatch(/isn't offered/);
  });

  it("renews CPR for a year and first aid for three", () => {
    const done = new Date("2026-12-10T00:00:00Z");
    expect(renewedExpiry("CPR", done)?.toISOString().slice(0, 10)).toBe("2027-12-10");
    expect(renewedExpiry("FIRST_AID", done)?.toISOString().slice(0, 10)).toBe("2029-12-10");
    expect(renewedExpiry("POLICE_CHECK", done)).toBeNull();
  });
});

describe("trainer badges", () => {
  const ok = { skill: "dementia-care", trainerName: "J. Nguyen", evidence: "Observed in the simulation lab with a role-played resident.", observed: true };

  it("accepts a complete sign-off and notes a missing unit without blocking", () => {
    const r = checkBadge({ unitsCompleted: [], badges: [] }, ok);
    expect(r.errors).toEqual([]);
    expect(r.notes[0]).toMatch(/CHCAGE011/);
    expect(checkBadge({ unitsCompleted: ["CHCAGE011"], badges: [] }, ok).notes).toEqual([]);
  });

  it("requires observation, evidence, a trainer and no duplicate", () => {
    const r = checkBadge({ unitsCompleted: [], badges: [{ skill: "dementia-care", revokedAt: null }] }, { ...ok, observed: false, evidence: "ok", trainerName: "" });
    expect(r.errors).toHaveLength(4);
    expect(checkBadge({ unitsCompleted: [], badges: [{ skill: "dementia-care", revokedAt: NOW }] }, ok).errors).toEqual([]);
  });

  it("maps skills to units", () => {
    expect(unitForSkill("hoist")).toBe("HLTWHS005");
    expect(unitForSkill("peg-feeding")).toBeNull();
  });
});

describe("placement references", () => {
  it("validates the supervisor form", () => {
    const good = { reliability: "4", careQuality: "3", teamwork: "4", communication: "3", wouldRehire: "YES", comment: "", supervisorRole: "Clinical nurse educator", confirm: "on" };
    expect(ReferenceForm.safeParse(good).success).toBe(true);
    expect(ReferenceForm.safeParse({ ...good, reliability: "5" }).success).toBe(false);
    expect(ReferenceForm.safeParse({ ...good, confirm: undefined }).success).toBe(false);
  });

  it("works once and expires", () => {
    expect(linkState({ status: "REQUESTED", expiresAt: inDays(3), submittedAt: null }, NOW)).toBe("open");
    expect(linkState({ status: "REQUESTED", expiresAt: inDays(-1), submittedAt: null }, NOW)).toBe("expired");
    expect(linkState({ status: "SUBMITTED", expiresAt: inDays(3), submittedAt: NOW }, NOW)).toBe("used");
    expect(linkState({ status: "REQUESTED", expiresAt: null, submittedAt: null }, NOW)).toBe("unsent");
  });

  it("only a would-hire-again reference adds a reason", () => {
    const ref = { status: "SUBMITTED", wouldRehire: "YES", facilityName: "Banksia Gardens", facilityId: "f1" };
    expect(referenceReasons(ref, "f1")).toEqual({ reasons: ["Did their placement here and the supervisor would hire again"], sameSite: true });
    expect(referenceReasons(ref, "f2").reasons[0]).toMatch(/Banksia Gardens would hire again/);
    expect(referenceReasons({ ...ref, wouldRehire: "UNSURE" }, "f1").reasons).toEqual([]);
    expect(averageRating({ reliability: 4, careQuality: 3, teamwork: 4, communication: null })).toBe(3.7);
  });
});

describe("language and culture matching", () => {
  const worker = (over: Partial<MatchWorker> = {}): MatchWorker => ({
    id: "w", name: "W", visaType: "CITIZEN", qualifiedRoles: ["PERSONAL_CARE"], credentials: [], acceptedShifts: [],
    lat: -33.8, lng: 151, languages: [], skills: [], unitsCompleted: [], priorShiftsHere: 0, totalShifts: 5, isFavourite: false, graduatedAt: null, ...over,
  });
  const shift = (over: Partial<MatchShift> = {}): MatchShift => ({
    role: "PERSONAL_CARE", setting: "AGED_CARE", startsAt: inDays(2), endsAt: inDays(2.3), involvesChildren: false, lat: -33.8, lng: 151, skills: [], language: null, ...over,
  });

  it("scores the requested language highest, then resident languages, plus culture", () => {
    expect(languageAndCulture(worker({ languages: ["Greek"] }), shift({ language: "Greek" }))).toBe(10);
    expect(languageAndCulture(worker({ languages: ["arabic"] }), shift({ residentLanguages: ["Arabic"] }))).toBe(6);
    const r: string[] = [];
    expect(languageAndCulture(worker({ languages: ["Arabic"], culturalKnowledge: ["halal"] }), shift({ residentLanguages: ["Arabic"], culturalNeeds: ["halal"] }), r)).toBe(10);
    expect(r).toEqual(["Speaks Arabic, which many residents here speak", "Knows Halal food and Muslim prayer needs"]);
  });

  it("counts a completed cultural safety unit and never subtracts", () => {
    expect(languageAndCulture(worker({ unitsCompleted: ["CHCDIV002"] }), shift({ culturalNeeds: ["first-nations"] }))).toBe(4);
    expect(languageAndCulture(worker(), shift({ language: "Greek", residentLanguages: ["Arabic"], culturalNeeds: ["halal"] }))).toBe(0);
  });

  it("a same-site reference counts as familiarity", () => {
    const ref = { status: "SUBMITTED", wouldRehire: "YES", facilityName: "Banksia", facilityId: "f1" };
    const base = scoreWorker(worker(), shift({ facilityId: "f1" }), NOW).score;
    const withRef = scoreWorker(worker({ references: [ref] }), shift({ facilityId: "f1" }), NOW);
    expect(withRef.score - base).toBe(10);
    expect(withRef.reasons).toContain("Did their placement here and the supervisor would hire again");
  });
});
