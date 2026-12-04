/**
 * Staff accounts: password hashing, session tokens and sign-in rules. No Next.js imports here, so
 * the command-line tool (prisma/staff.ts) and the tests can use it too.
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { isSignupPath } from "./member-auth";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;

export const STAFF_COOKIE = "cm_staff";
export const SESSION_HOURS = 12;
export const MIN_PASSWORD = 12;
export const MAX_FAILED = 5; // wrong passwords in a row before the account pauses
export const LOCK_MINUTES = 15;

const N = 16384, R = 8, P = 1, LEN = 32;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize("NFKC"), salt, LEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, key] = stored.split("$");
  if (alg !== "scrypt" || !salt || !key) return false;
  const want = Buffer.from(key, "base64url");
  const got = await scrypt(password.normalize("NFKC"), Buffer.from(salt, "base64url"), want.length, { N: Number(n), r: Number(r), p: Number(p) });
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Checked against a made-up hash when the email is unknown, so timing doesn't reveal which emails exist. */
let dummy: Promise<string> | undefined;
export const dummyHash = () => (dummy ??= hashPassword(randomBytes(12).toString("hex")));

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Easy to read out or type: 4 groups of 4 from an alphabet without 0/O/1/l/I. About 90 bits. */
export function tempPassword(): string {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(16);
  const chars = [...bytes].map((b) => abc[b % abc.length]); // 256 % 31 bias is negligible here
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join("")).join("-");
}

export function passwordProblem(pw: string, email?: string): string | null {
  if (pw.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (pw.length > 200) return "That password is too long.";
  if (new Set(pw).size < 5) return "Use a less repetitive password.";
  if (email && pw.toLowerCase().includes(email.split("@")[0].toLowerCase()) && email.split("@")[0].length >= 4) return "Don't use your email name in the password.";
  if (/^(password|carematch|qwerty|12345)/i.test(pw)) return "Choose a less common password.";
  return null;
}

export const normaliseEmail = (e: string) => e.trim().toLowerCase();
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200;

/** Only same-site paths are followed after sign-in, never another website. */
export function safeNext(next: unknown): string {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") && !n.startsWith("/login") ? n : "/";
}

/** Pages anyone may open without a staff sign-in: sign-up and sign-in pages, and candidate interview links. */
export function isPublicPath(path: string): boolean {
  return (
    isSignupPath(path) ||
    path === "/login" ||
    path === "/privacy" ||
    path === "/favicon.ico" ||
    path === "/manifest.webmanifest" ||
    path.startsWith("/_next/") ||
    path.startsWith("/apply/") ||
    path.startsWith("/api/apply/") ||
    path.startsWith("/api/cron/") // these check their own secret
  );
}

/** How a failed sign-in changes the account: count it, and pause the account after too many. */
export function afterFailure(failed: number, now = new Date()): { failedSignIns: number; lockedUntil: Date | null } {
  const n = failed + 1;
  return n >= MAX_FAILED ? { failedSignIns: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) } : { failedSignIns: n, lockedUntil: null };
}
