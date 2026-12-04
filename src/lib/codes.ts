import "server-only";
import { cookies } from "next/headers";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { clientIp } from "./staff";
import { emailEnabled, sendEmails } from "./email";
import { CODES_PER_HOUR, CODE_ATTEMPTS, CODE_MINUTES, PROOF_COOKIE, PROOF_MINUTES, cleanCode, hashCode, newCode, newLinkToken, sha256 } from "./member-auth";

/**
 * One-time codes that confirm an email address. Email for now; SMS can be added as another channel
 * in `deliver` once an SMS provider is chosen, without changing the sign-up pages.
 */

/** True when codes can't be emailed, but the server is a demo or a developer's computer: the code is shown on screen instead. */
export function showCodeOnScreen(): boolean {
  return !emailEnabled() && (process.env.DEMO_MODE === "1" || process.env.NODE_ENV !== "production");
}

/** The on-screen code carried through a wrong try, only where codes are shown on screen anyway. */
export const demo = (fd: FormData) => (showCodeOnScreen() ? String(fd.get("d") ?? "").slice(0, 6) || undefined : undefined);

/** Whether people can receive codes at all on this server. */
export const codesWork = () => emailEnabled() || showCodeOnScreen();

async function deliver(channel: "email", to: string, code: string, what: string): Promise<boolean> {
  // channel "sms" goes here when an SMS provider is added.
  if (channel !== "email") return false;
  if (!emailEnabled()) return showCodeOnScreen();
  const sent = await sendEmails([{
    to,
    subject: `${code} is your CareMatch code`,
    text: `Your code to ${what} is:\n\n${code}\n\nIt works for ${CODE_MINUTES} minutes. If you didn't ask for it, you can ignore this email.\n`,
  }]);
  return sent === 1;
}

export type SendResult = { ok: true; codeId: string; demoCode?: string } | { ok: false; error: string };

/** Sends a new code. `what` finishes the sentence "Your code to ...". */
export async function sendCode(purpose: string, email: string, what: string, data?: Prisma.InputJsonValue): Promise<SendResult> {
  if (!codesWork()) return { ok: false, error: "Sign-in codes can't be sent yet because email isn't set up on this server. Please contact us." };
  const hourAgo = new Date(Date.now() - 3_600_000);
  const recent = await db.loginCode.count({ where: { destination: email, createdAt: { gt: hourAgo } } });
  if (recent >= CODES_PER_HOUR) return { ok: false, error: "We've sent several codes to this email in the last hour. Check your inbox (and junk folder), or try again later." };
  const code = newCode();
  const row = await db.loginCode.create({
    data: { purpose, destination: email, codeHash: hashCode(code, purpose, email), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000), data, ip: await clientIp() },
  });
  if (!(await deliver("email", email, code, what))) {
    await db.loginCode.delete({ where: { id: row.id } });
    return { ok: false, error: "We couldn't send the email just now. Check the address and try again." };
  }
  return { ok: true, codeId: row.id, demoCode: emailEnabled() ? undefined : code };
}

export type VerifyResult = { ok: true; email: string; data: Prisma.JsonValue } | { ok: false; error: string; restart?: boolean };

/**
 * Checks a code typed by the person. On success the browser gets a short-lived proof that this email
 * was confirmed, which the next step (the sign-up form) reads with `readProof`.
 */
export async function verifyCode(codeId: string, purpose: string, typed: string): Promise<VerifyResult> {
  const row = await db.loginCode.findUnique({ where: { id: codeId } });
  if (!row || row.purpose !== purpose || row.usedAt) return { ok: false, error: "That code has already been used or has expired. Ask for a new one.", restart: true };
  if (row.expiresAt < new Date()) return { ok: false, error: "That code has expired. Ask for a new one.", restart: true };
  if (row.attempts >= CODE_ATTEMPTS) return { ok: false, error: "Too many wrong codes. Ask for a new one.", restart: true };
  const code = cleanCode(typed);
  if (!code || hashCode(code, purpose, row.destination) !== row.codeHash) {
    const n = row.attempts + 1;
    await db.loginCode.update({ where: { id: row.id }, data: { attempts: n } });
    return n >= CODE_ATTEMPTS
      ? { ok: false, error: "Too many wrong codes. Ask for a new one.", restart: true }
      : { ok: false, error: `That code isn't right. Check the latest email and try again (${CODE_ATTEMPTS - n} ${CODE_ATTEMPTS - n === 1 ? "try" : "tries"} left).` };
  }
  const proof = newLinkToken();
  const until = new Date(Date.now() + PROOF_MINUTES * 60_000);
  const used = await db.loginCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date(), proofHash: sha256(proof), proofUntil: until } });
  if (!used.count) return { ok: false, error: "That code has already been used. Ask for a new one.", restart: true };
  (await cookies()).set(PROOF_COOKIE, proof, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.ALLOW_HTTP_COOKIES, path: "/", maxAge: PROOF_MINUTES * 60 });
  return { ok: true, email: row.destination, data: row.data };
}

/** The email this browser confirmed with a code in the last half hour, for this purpose. */
export async function readProof(purpose: string): Promise<{ email: string; data: Prisma.JsonValue } | null> {
  const proof = (await cookies()).get(PROOF_COOKIE)?.value;
  if (!proof) return null;
  const row = await db.loginCode.findUnique({ where: { proofHash: sha256(proof) } });
  if (!row || row.purpose !== purpose || !row.proofUntil || row.proofUntil < new Date()) return null;
  return { email: row.destination, data: row.data };
}

/** Uses up the proof once the sign-up is finished, so the same browser can't sign up twice with it. */
export async function clearProof() {
  const jar = await cookies();
  const proof = jar.get(PROOF_COOKIE)?.value;
  if (proof) await db.loginCode.updateMany({ where: { proofHash: sha256(proof) }, data: { proofUntil: new Date(0) } });
  jar.delete(PROOF_COOKIE);
  // Old codes are only kept a day, for the hourly limit.
  await db.loginCode.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } } });
}
