import { describe, expect, it } from "vitest";
import type { CredentialLike } from "./compliance";
import { DAILY_ALERT_CAP, alertKey, alertLink, alertRecipients, relativeDay, shiftAlertText, type AlertShift, type AlertWorker } from "./shift-alerts";

const d = (s: string) => new Date(s);
const far = d("2030-01-01T00:00:00Z");
const v = (type: CredentialLike["type"]): CredentialLike => ({ type, status: "VERIFIED", expiresAt: far });
const creds = [v("FIRST_AID"), v("CPR"), v("CODE_OF_CONDUCT"), v("NDIS_SCREENING")];

// Parramatta, roughly; 0.009 degrees of latitude is about 1 km.
const site = { lat: -33.815, lng: 151.003 };
const kmNorth = (km: number) => ({ lat: site.lat + km * 0.009, lng: site.lng });

function worker(id: string, km: number, over: Partial<AlertWorker> = {}): AlertWorker {
  return {
    id, name: id, visaType: "CITIZEN", qualifiedRoles: ["PERSONAL_CARE"], credentials: creds, acceptedShifts: [],
    ...kmNorth(km), languages: [], skills: [], unitsCompleted: [], priorShiftsHere: 0, totalShifts: 0, isFavourite: false, graduatedAt: null,
    shiftAlerts: true, alertRadiusKm: 15, alertsLast24h: 0,
    ...over,
  };
}

// Tue 8 Dec 2026, 7am to 3pm Sydney.
const shift: AlertShift = { id: "s1", role: "PERSONAL_CARE", setting: "AGED_CARE", startsAt: d("2026-12-07T20:00:00Z"), endsAt: d("2026-12-08T04:00:00Z"), involvesChildren: false, ...site, skills: [], language: null };

const ids = (r: { workerId: string }[]) => r.map((x) => x.workerId);

describe("who gets a shift alert", () => {
  it("alerts cleared workers within their own range, nearest first", () => {
    const r = alertRecipients([worker("far", 12), worker("near", 2), worker("out", 20)], shift);
    expect(ids(r)).toEqual(["near", "far"]);
    expect(r[0].km).toBeCloseTo(2, 0);
  });

  it("never alerts a worker who would be blocked at booking", () => {
    const missingCpr = worker("a", 1, { credentials: [v("FIRST_AID"), v("CODE_OF_CONDUCT"), v("NDIS_SCREENING")] });
    const wrongRole = worker("b", 1, { qualifiedRoles: ["DISABILITY_SUPPORT"] });
    const clash = worker("c", 1, { acceptedShifts: [{ startsAt: shift.startsAt, endsAt: shift.endsAt }] });
    expect(alertRecipients([missingCpr, wrongRole, clash, worker("ok", 1)], shift).map((x) => x.workerId)).toEqual(["ok"]);
  });

  it("respects a worker who turned alerts off or already passed on the shift", () => {
    const r = alertRecipients([worker("off", 1, { shiftAlerts: false }), worker("passed", 1), worker("ok", 1)], shift, { skip: new Set(["passed"]) });
    expect(ids(r)).toEqual(["ok"]);
  });

  it("caps ordinary alerts per day, but not urgent ones", () => {
    const busy = worker("busy", 1, { alertsLast24h: DAILY_ALERT_CAP });
    expect(ids(alertRecipients([busy], shift))).toEqual([]);
    expect(ids(alertRecipients([busy], shift, { urgent: true }))).toEqual(["busy"]);
  });

  it("an urgent broadcast can be narrower than a worker's range, never wider", () => {
    const ws = [worker("a", 3), worker("b", 8), worker("c", 20, { alertRadiusKm: 10 })];
    expect(ids(alertRecipients(ws, shift, { urgent: true, radiusKm: 5 }))).toEqual(["a"]);
    expect(ids(alertRecipients(ws, shift, { urgent: true, radiusKm: 25 }))).toEqual(["a", "b"]);
  });
});

describe("alert wording", () => {
  const input = { facilityName: "Harbourview Aged Care", suburb: "Parramatta", startsAt: shift.startsAt, endsAt: shift.endsAt, hourlyRate: 38.5, km: 3.2 };

  it("says today or tomorrow in Sydney time", () => {
    expect(relativeDay(shift.startsAt, d("2026-12-07T21:00:00Z"))).toBe("today"); // 8am Tue Sydney
    expect(relativeDay(shift.startsAt, d("2026-12-07T02:00:00Z"))).toBe("tomorrow"); // 1pm Mon Sydney
    expect(relativeDay(shift.startsAt, d("2026-12-05T02:00:00Z"))).toBeNull();
  });

  it("ordinary and urgent alerts", () => {
    const now = d("2026-12-07T02:00:00Z");
    const a = shiftAlertText(input, false, now);
    expect(a.title).toBe("New shift 3.2 km away, tomorrow");
    expect(a.body).toContain("Harbourview Aged Care, Parramatta");
    expect(a.body).toContain("$38.50/h base");
    const u = shiftAlertText(input, true, now);
    expect(u.title).toBe("Urgent: shift tomorrow, 3.2 km away");
    expect(u.body).toMatch(/First to accept gets it/);
  });

  it("keys and links", () => {
    expect(alertKey("urgent", "s1", "w1")).toBe("urgent:s1:w1");
    expect(alertLink("s1")).toBe("/worker?tab=shifts&focus=s1");
  });
});
