"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { clearProof, demo, sendCode, verifyCode } from "@/lib/codes";
import { candidateFromSignup, hasSubmitted } from "@/lib/hiring/store";
import { normaliseEmail, validEmail } from "@/lib/staff-auth";
import { normaliseMobile, withMessage } from "@/lib/member-auth";

/**
 * Job candidates applying through a role's sign-up link: name, email, mobile and the privacy tick,
 * then a code to confirm the email, then straight to the questions. Coming back works the same way
 * with just the email. No passwords.
 */

async function openRole(code: string) {
  if (!/^[a-z0-9]{6,20}$/.test(code)) return null;
  const role = await db.hiringRole.findUnique({ where: { shareCode: code } });
  return role && role.status === "OPEN" ? role : null;
}

type Pending = { mode: "new" | "continue"; name?: string; phone?: string | null; consent?: boolean };

export async function jobsStart(fd: FormData) {
  const code = String(fd.get("share") ?? "");
  const base = `/jobs/${encodeURIComponent(code)}`;
  const role = await openRole(code);
  if (!role) redirect(base);
  const mode = fd.get("mode") === "continue" ? "continue" : "new";
  const email = normaliseEmail(String(fd.get("email") ?? ""));
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  const mobileRaw = String(fd.get("mobile") ?? "").slice(0, 20);
  const back: (error: string) => never = (error) => redirect(withMessage(base, { error, mode: mode === "continue" ? "continue" : undefined, name, email, mobile: mobileRaw }));
  if (!validEmail(email)) back("Enter your email address.");
  let data: Pending = { mode };
  if (mode === "new") {
    if (name.length < 2) back("Enter your full name.");
    const phone = normaliseMobile(mobileRaw);
    if (!phone) back("Enter an Australian mobile number, like 0412 345 678.");
    if (fd.get("consent") !== "on") back("Please tick the box to agree to how your answers are used.");
    data = { mode, name, phone, consent: true };
  }
  if (await hasSubmitted(role!.id, email)) redirect(`${base}?done=1`);
  const r = await sendCode(`candidate:${role!.id}`, email, `start your application for ${role!.title}`, data);
  if (!r.ok) back(r.error);
  redirect(withMessage(base, { step: "code", c: r.codeId, d: r.demoCode }));
}

export async function jobsVerify(fd: FormData) {
  const code = String(fd.get("share") ?? "");
  const base = `/jobs/${encodeURIComponent(code)}`;
  const role = await openRole(code);
  if (!role) redirect(base);
  const codeId = String(fd.get("c") ?? "");
  const r = await verifyCode(codeId, `candidate:${role!.id}`, String(fd.get("code") ?? ""));
  if (!r.ok) redirect(r.restart ? withMessage(base, { error: r.error }) : withMessage(base, { step: "code", c: codeId, error: r.error, d: demo(fd) }));
  await clearProof();
  const data = (r.data ?? { mode: "continue" }) as Pending;
  if (await hasSubmitted(role!.id, r.email)) redirect(`${base}?done=1`);
  const found = await candidateFromSignup(role!, r.email, data, data.mode === "new");
  if (!found) redirect(withMessage(base, { error: "We couldn't find an unfinished application with that email. Start a new one below." }));
  redirect(`/apply/${found!.token}`);
}
