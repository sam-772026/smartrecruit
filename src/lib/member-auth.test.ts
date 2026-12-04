import { describe, expect, it } from "vitest";
import {
  STUDENT_MISMATCH_LIMIT, cleanCode, cleanStudentId, formatMobile, hashCode, isMemberPath, isPlaceholderEmail, maskEmail, matchStudent,
  newCode, newShareCode, normaliseMobile, parseBirthDate, signInPathFor, withMessage,
} from "./member-auth";

const dob = new Date(Date.UTC(2001, 2, 15));
const now = new Date("2026-12-04T03:00:00Z");

describe("one-time codes", () => {
  it("are six digits and hashed per purpose and address", () => {
    for (let i = 0; i < 50; i++) expect(newCode()).toMatch(/^\d{6}$/);
    expect(hashCode("123456", "student", "a@b.co")).not.toBe(hashCode("123456", "facility", "a@b.co"));
    expect(hashCode("123456", "student", "a@b.co")).not.toBe(hashCode("123456", "student", "c@b.co"));
  });
  it("accept what people type, and nothing else", () => {
    expect(cleanCode(" 123 456 ")).toBe("123456");
    expect(cleanCode("123-456")).toBe("123456");
    expect(cleanCode("12345")).toBeNull();
    expect(cleanCode("12345a")).toBeNull();
  });
  it("sign-up links are hard to guess", () => {
    const a = newShareCode();
    expect(a).toMatch(/^[a-z2-9]{10}$/);
    expect(newShareCode()).not.toBe(a);
  });
});

describe("contact details", () => {
  it("reads Australian mobiles however they are written", () => {
    for (const m of ["0412 345 678", "+61 412 345 678", "61412345678", "(04) 1234-5678"]) expect(normaliseMobile(m)).toBe("+61412345678");
    for (const m of ["02 9876 5432", "12345", "+1 415 555 0100", ""]) expect(normaliseMobile(m)).toBeNull();
    expect(formatMobile("+61412345678")).toBe("0412 345 678");
  });
  it("only takes believable dates of birth", () => {
    expect(parseBirthDate("2001-03-15", now)?.toISOString()).toBe("2001-03-15T00:00:00.000Z");
    expect(parseBirthDate("2001-02-31", now)).toBeNull();
    expect(parseBirthDate("2020-01-01", now)).toBeNull(); // too young
    expect(parseBirthDate("1900-01-01", now)).toBeNull();
    expect(parseBirthDate("15/03/2001", now)).toBeNull(); // the date field always sends YYYY-MM-DD
  });
  it("compares student IDs the way the import stores them", () => {
    expect(cleanStudentId(" s0001 ")).toBe("S0001");
    expect(cleanStudentId("ab 12")).toBe("AB12");
    expect(cleanStudentId("x")).toBeNull();
    expect(cleanStudentId("<script>")).toBeNull();
  });
  it("hides most of an email", () => {
    expect(maskEmail("sam@example.com")).toBe("s••@example.com");
    expect(maskEmail("alexandra@x.org")).toBe("a••••••@x.org");
    expect(isPlaceholderEmail("s0001@students.invalid")).toBe(true);
  });
  it("builds form addresses without empty values", () => {
    expect(withMessage("/join", { error: "No good", email: "" })).toBe("/join?error=No+good");
    expect(withMessage("/jobs/x?step=code", { c: "1" })).toBe("/jobs/x?step=code&c=1");
    expect(withMessage("/join", {})).toBe("/join");
  });
});

describe("matching a student sign-up to their record", () => {
  const record = { id: "w1", dateOfBirth: dob, signedUpAt: null };
  it("lets them straight in when the student ID and date of birth match an unclaimed record", () => {
    expect(matchStudent(new Date(Date.UTC(2001, 2, 15)), record, 0)).toEqual({ kind: "link", workerId: "w1" });
  });
  it("sends everything else to staff", () => {
    expect(matchStudent(dob, null, 0).kind).toBe("pending");
    expect(matchStudent(new Date(Date.UTC(2001, 2, 16)), record, 0)).toMatchObject({ kind: "pending", reason: expect.stringMatching(/date of birth doesn't match/) });
    expect(matchStudent(dob, { ...record, dateOfBirth: null }, 0)).toMatchObject({ kind: "pending", reason: expect.stringMatching(/no date of birth/) });
    expect(matchStudent(dob, { ...record, signedUpAt: now }, 0)).toMatchObject({ kind: "pending", reason: expect.stringMatching(/already has an account/) });
  });
  it("stops matching a student ID after repeated wrong dates of birth, even with the right one", () => {
    expect(matchStudent(dob, record, STUDENT_MISMATCH_LIMIT - 1).kind).toBe("link");
    expect(matchStudent(dob, record, STUDENT_MISMATCH_LIMIT).kind).toBe("pending");
  });
});

describe("which pages need which sign-in", () => {
  it("lets students and facility teams into their own apps only", () => {
    for (const p of ["/worker", "/worker/checks", "/facility", "/facility/team", "/api/video/upload", "/api/interview/clip", "/api/geocode"]) expect(isMemberPath(p)).toBe(true);
    for (const p of ["/rto", "/ops", "/account", "/api/rto/outcomes.csv", "/api/hiring/clip/1", "/workers", "/facilityx"]) expect(isMemberPath(p)).toBe(false);
  });
  it("sends signed-out people to the right sign-in page", () => {
    expect(signInPathFor("/worker/checks")).toBe("/join");
    expect(signInPathFor("/facility/new")).toBe("/facility/login");
    expect(signInPathFor("/rto")).toBe("/login");
  });
});
