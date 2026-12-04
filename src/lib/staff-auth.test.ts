import { describe, expect, it } from "vitest";
import { afterFailure, hashPassword, hashToken, isPublicPath, LOCK_MINUTES, MAX_FAILED, newToken, passwordProblem, safeNext, tempPassword, verifyPassword } from "./staff-auth";
import { ACTION_GROUPS, csvCell, groupWhere } from "./activity";

describe("staff passwords", () => {
  it("verifies the right password and rejects others", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("correct horse batterY", h)).toBe(false);
    expect(await verifyPassword("anything", "not-a-hash")).toBe(false);
  });
  it("salts every hash", async () => {
    expect(await hashPassword("same password here")).not.toBe(await hashPassword("same password here"));
  });
  it("makes readable temporary passwords that pass the rules", () => {
    const p = tempPassword();
    expect(p).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(passwordProblem(p)).toBeNull();
    expect(new Set(Array.from({ length: 50 }, tempPassword)).size).toBe(50);
  });
  it("rejects weak passwords", () => {
    expect(passwordProblem("short")).toMatch(/12/);
    expect(passwordProblem("aaaaaaaaaaaaaaa")).toMatch(/repetitive/);
    expect(passwordProblem("password123456")).toBeTruthy();
    expect(passwordProblem("jordan-likes-tea-2026", "jordan@example.com")).toMatch(/email/);
    expect(passwordProblem("a quiet morning walk")).toBeNull();
  });
});

describe("sessions and sign-in", () => {
  it("stores only a hash of the session token", () => {
    const t = newToken();
    expect(t.length).toBeGreaterThan(40);
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).not.toContain(t);
  });
  it("pauses an account after too many wrong passwords", () => {
    let state = { failedSignIns: 0, lockedUntil: null as Date | null };
    const now = new Date("2026-12-02T00:00:00Z");
    for (let i = 0; i < MAX_FAILED - 1; i++) state = afterFailure(state.failedSignIns, now);
    expect(state.lockedUntil).toBeNull();
    state = afterFailure(state.failedSignIns, now);
    expect(state.lockedUntil!.getTime() - now.getTime()).toBe(LOCK_MINUTES * 60_000);
    expect(state.failedSignIns).toBe(0);
  });
  it("only follows same-site paths after sign-in", () => {
    expect(safeNext("/rto/hiring")).toBe("/rto/hiring");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("/login?next=/x")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
  it("leaves only sign-up, sign-in and candidate links open", () => {
    for (const p of ["/", "/login", "/join", "/join/code", "/jobs/abc234", "/facility/login", "/facility/register", "/facility/forgot", "/facility/password/abc", "/apply/abc", "/api/apply/clip", "/_next/static/x.js", "/api/cron/purge-candidates"]) expect(isPublicPath(p)).toBe(true);
    for (const p of ["/rto", "/rto/hiring", "/rto/signups", "/api/hiring/clip/1", "/account", "/applyx", "/loginx", "/joinx", "/reference/abc", "/worker", "/facility", "/facility/team", "/facility/loginx", "/ops"]) expect(isPublicPath(p)).toBe(false);
  });
});

describe("activity log", () => {
  const known = ["hiring.candidate.invited", "hiring.candidate.decided", "hiring.candidate.deleted", "hiring.role.updated", "hiring.clip.viewed", "hiring.candidate.viewed", "hiring.candidate.submitted", "staff.signed-in", "staff.added", "video.viewed"];
  it("key actions cover invite, decide, edit questions, delete and viewing recordings", () => {
    const key = groupWhere("key", known).action!.in;
    for (const a of ["hiring.candidate.invited", "hiring.candidate.decided", "hiring.role.updated", "hiring.candidate.deleted", "hiring.clip.viewed", "staff.added", "video.viewed"]) expect(key).toContain(a);
    expect(key).not.toContain("staff.signed-in");
    expect(key).not.toContain("hiring.candidate.submitted");
  });
  it("everything means no filter", () => {
    expect(groupWhere("all", known)).toEqual({});
    expect(ACTION_GROUPS.map((g) => g.id)).toContain("signins");
  });
  it("makes CSV cells safe for spreadsheets", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell(null)).toBe("");
    expect(csvCell({ decision: "NEXT_ROUND" })).toBe('"{""decision"":""NEXT_ROUND""}"');
  });
});
