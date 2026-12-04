/**
 * Sign-up and sign-in rules for students, graduates, facility teams and job candidates. No Next.js
 * imports, so the tests can use it directly. The server side lives in codes.ts and member.ts.
 *
 * Students and candidates never have a password: they confirm their email with a six-digit code each
 * time. Facility team members sign in with an email and a password they set from an invite link.
 */
import { createHash, randomBytes, randomInt } from "node:crypto";

export const MEMBER_COOKIE = "cm_member";
export const PROOF_COOKIE = "cm_proof";

export const CODE_MINUTES = 10; // a code works for this long
export const CODE_ATTEMPTS = 5; // wrong tries before a code stops working
export const CODES_PER_HOUR = 5; // codes one email address can be sent in an hour
export const PROOF_MINUTES = 30; // after the right code, time to finish the sign-up form
export const WORKER_SESSION_DAYS = 30; // the worker app is on their own phone
export const FACILITY_SESSION_HOURS = 12;
export const INVITE_DAYS = 7; // a facility invite link
export const RESET_HOURS = 2; // a facility password reset link
export const STUDENT_MISMATCH_LIMIT = 3; // wrong dates of birth for one student ID in a day before it stops matching on its own

export type CodePurpose = "student" | "facility" | `candidate:${string}`;

/** Six digits, any of a million, from a secure source. */
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const hashCode = (code: string, purpose: string, destination: string) => createHash("sha256").update(`${purpose}\n${destination}\n${code}`).digest("hex");
export const newLinkToken = () => randomBytes(24).toString("base64url");
export const sha256 = (t: string) => createHash("sha256").update(t).digest("hex");

/** A short code for a role's public sign-up link: hard to guess, easy to paste. */
export function newShareCode(): string {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  return [...randomBytes(10)].map((b) => abc[b % abc.length]).join("");
}

/** What a person types in the code box: digits only, spaces and dashes ignored. */
export function cleanCode(raw: string): string | null {
  const d = raw.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(d) ? d : null;
}

/**
 * An Australian mobile number in +61 form, or null. Accepts the ways people write it:
 * "0412 345 678", "+61 412 345 678", "61412345678".
 */
export function normaliseMobile(raw: string): string | null {
  let d = raw.replace(/[\s().-]/g, "");
  if (d.startsWith("+61")) d = "0" + d.slice(3);
  else if (/^61\d{9}$/.test(d)) d = "0" + d.slice(2);
  return /^04\d{8}$/.test(d) ? `+61${d.slice(1)}` : null;
}

/** "0412 345 678" for showing a stored +61 number. */
export function formatMobile(m: string | null | undefined): string {
  if (!m) return "";
  const d = m.startsWith("+61") ? "0" + m.slice(3) : m;
  return /^04\d{8}$/.test(d) ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : m;
}

/** A date of birth from a date field (YYYY-MM-DD), as midnight UTC, or null if it isn't believable. */
export function parseBirthDate(raw: string, now = new Date()): Date | null {
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null; // e.g. 31 February
  const age = (now.getTime() - d.getTime()) / (365.25 * 86_400_000);
  return age >= 14 && age <= 100 ? d : null;
}

export const sameDay = (a: Date, b: Date) => a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);

/** Student IDs are compared in upper case without spaces, the way the import stores them. */
export function cleanStudentId(raw: string): string | null {
  const s = raw.trim().toUpperCase().replace(/\s+/g, "");
  return /^[A-Z0-9][A-Z0-9/_-]{1,29}$/.test(s) ? s : null;
}

/** Emails the import made up for students it had no email for. Nobody can sign in with these. */
export const isPlaceholderEmail = (e: string) => e.endsWith("@students.invalid");

export type StudentRecord = { id: string; dateOfBirth: Date | null; signedUpAt: Date | null };
export type MatchOutcome = { kind: "link"; workerId: string } | { kind: "pending"; reason: string };

/**
 * Whether a student signing up can go straight in. They must name a student record that has never
 * been signed up to, and their date of birth must match it. Anything else waits for staff, with the
 * reason shown to staff (never to the person, so it can't be used to guess someone's details).
 */
export function matchStudent(dob: Date, record: StudentRecord | null, recentMismatches: number): MatchOutcome {
  if (!record) return { kind: "pending", reason: "No student record has that student ID." };
  if (record.signedUpAt) return { kind: "pending", reason: "That student record already has an account. Check this is the same person before linking." };
  if (recentMismatches >= STUDENT_MISMATCH_LIMIT) return { kind: "pending", reason: "Several sign-ups with this student ID had the wrong date of birth today, so it wasn't matched automatically." };
  if (!record.dateOfBirth) return { kind: "pending", reason: "The student record has no date of birth to check against. Import it from VETtrak, or check by hand." };
  if (!sameDay(record.dateOfBirth, dob)) return { kind: "pending", reason: "The date of birth doesn't match the student record." };
  return { kind: "link", workerId: record.id };
}

/** Where a signed-out visitor to a members' page is sent. */
export function signInPathFor(path: string): string {
  if (path.startsWith("/worker")) return "/join";
  if (path.startsWith("/facility")) return "/facility/login";
  return "/login";
}

/**
 * Pages a signed-in student or facility team member may open. Everything else (the RTO console,
 * ops, staff hiring) still needs a staff sign-in.
 */
export function isMemberPath(path: string): boolean {
  return (
    path === "/worker" || path.startsWith("/worker/") ||
    path === "/facility" || path.startsWith("/facility/") ||
    path.startsWith("/api/video/") ||
    path === "/api/interview/clip" || path.startsWith("/api/interview/clip/") ||
    path === "/api/geocode"
  );
}

/** Sign-up and sign-in pages anyone can open. */
export function isSignupPath(path: string): boolean {
  return (
    path === "/" ||
    path === "/join" || path.startsWith("/join/") ||
    path.startsWith("/jobs/") ||
    path === "/facility/login" || path === "/facility/register" || path === "/facility/forgot" ||
    path.startsWith("/facility/password/")
  );
}

/** "/path?error=..." for sending a person back to a form with a message. Empty values are left out. */
export function withMessage(path: string, params: Record<string, string | undefined | null>): string {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])));
  const s = q.toString();
  return s ? `${path}${path.includes("?") ? "&" : "?"}${s}` : path;
}

/** "s•••@example.com", for showing which address a code went to without printing it in full in the address bar. */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return email;
  return `${user.slice(0, 1)}${"•".repeat(Math.min(6, Math.max(2, user.length - 1)))}@${domain}`;
}
