"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Setting } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { clientIp } from "@/lib/staff";
import { emailEnabled } from "@/lib/email";
import { clearProof, demo, readProof, sendCode, verifyCode } from "@/lib/codes";
import { endAllMemberSessions, endMemberSession, getMember, startMemberSession } from "@/lib/member";
import { afterFailure, dummyHash, hashPassword, normaliseEmail, passwordProblem, validEmail, verifyPassword } from "@/lib/staff-auth";
import { normaliseMobile, withMessage } from "@/lib/member-auth";
import { createFacility, emailPasswordLink, findUserByLinkToken, issuePasswordLink } from "@/lib/facility-accounts";
import { notifyAdmins } from "@/lib/notify-staff";
import { SETTING_LABELS } from "@/lib/compliance";

export type LinkState = { error?: string; ok?: string; link?: string; emailed?: boolean; values?: Record<string, string> } | undefined;

// ---- Sign in ----

const ipFails = new Map<string, { n: number; until: number }>();
const IP_LIMIT = 20, IP_WINDOW = 15 * 60_000;

export async function facilitySignIn(fd: FormData) {
  const email = normaliseEmail(String(fd.get("email") ?? ""));
  const password = String(fd.get("password") ?? "");
  const ip = (await clientIp()) ?? "unknown";
  const now = Date.now();
  const back = (error: string) => redirect(withMessage("/facility/login", { error, email }));
  const f = ipFails.get(ip);
  if (f && f.until > now && f.n >= IP_LIMIT) back("Too many attempts from this connection. Wait 15 minutes and try again.");
  const fail = async (userId: string | null, why: string) => {
    const cur = ipFails.get(ip);
    ipFails.set(ip, cur && cur.until > now ? { n: cur.n + 1, until: cur.until } : { n: 1, until: now + IP_WINDOW });
    await db.auditEvent.create({ data: { actor: "sign-in", action: "facility.sign-in-failed", subject: userId ? `facility-user:${userId}` : "unknown", detail: { email: email.slice(0, 200), why }, ip } });
  };

  const user = email ? await db.facilityUser.findUnique({ where: { email }, include: { facility: { select: { status: true } } } }) : null;
  if (!user || !user.active || !user.passwordHash) {
    await verifyPassword(password, await dummyHash());
    await fail(user?.id ?? null, !user ? "unknown email" : !user.active ? "inactive" : "no password yet");
    back(user && !user.passwordHash ? "You haven't set a password yet. Use the link in your invitation email, or choose \"Forgot your password?\" to get a new one." : "That email and password don't match an account.");
  }
  const u = user!;
  if (u.lockedUntil && u.lockedUntil > new Date()) {
    await fail(u.id, "paused");
    back("Too many wrong passwords, so this account is paused for 15 minutes. Try again later, or reset your password.");
  }
  if (!(await verifyPassword(password, u.passwordHash!))) {
    await db.facilityUser.update({ where: { id: u.id }, data: afterFailure(u.failedSignIns) });
    await fail(u.id, "wrong password");
    back("That email and password don't match an account.");
  }
  if (u.facility.status === "DECLINED" || u.facility.status === "PAUSED") {
    await fail(u.id, `facility ${u.facility.status.toLowerCase()}`);
    back("This facility's access to CareMatch is switched off. Please contact us if you think that's a mistake.");
  }
  await db.facilityUser.update({ where: { id: u.id }, data: { failedSignIns: 0, lockedUntil: null, lastSignInAt: new Date() } });
  await startMemberSession("facility", u.id);
  await db.auditEvent.create({ data: { actor: `facility:${u.facilityId}`, action: "facility.signed-in", subject: `facility-user:${u.id}`, ip } });
  redirect("/facility");
}

export async function memberSignOut() {
  const m = await getMember();
  await endMemberSession();
  redirect(m?.kind === "facility" ? "/facility/login" : "/join");
}

// ---- Forgotten password and invite links ----

export async function facilityForgot(fd: FormData) {
  const email = normaliseEmail(String(fd.get("email") ?? ""));
  if (!validEmail(email)) redirect(withMessage("/facility/forgot", { error: "Enter your email address." }));
  if (!emailEnabled()) redirect(withMessage("/facility/forgot", { error: "Password emails aren't set up on this server yet. Please ask your contact at the RTO to send you a new link." }));
  const u = await db.facilityUser.findUnique({ where: { email }, include: { facility: true } });
  const recent = u ? await db.auditEvent.count({ where: { action: "facility.user.reset-link", subject: `facility-user:${u.id}`, at: { gt: new Date(Date.now() - 3_600_000) } } }) : 0;
  if (u && u.active && recent < 3 && u.facility.status !== "DECLINED" && u.facility.status !== "PAUSED") {
    const url = await issuePasswordLink(u.id, "reset", `facility-user:${u.id}`);
    await emailPasswordLink(u, u.facility.name, url, "reset");
  }
  // The same answer either way, so this page can't be used to find out who has an account.
  redirect(withMessage("/facility/forgot", { ok: "If that email has a CareMatch facility account, we've sent it a link to choose a new password. It works for 2 hours." }));
}

export async function facilitySetPassword(fd: FormData) {
  const token = String(fd.get("token") ?? "");
  const u = await findUserByLinkToken(token);
  if (!u) redirect(`/facility/password/${encodeURIComponent(token)}`);
  const pw = String(fd.get("password") ?? "");
  const back = (error: string) => redirect(withMessage(`/facility/password/${encodeURIComponent(token)}`, { error }));
  if (pw !== String(fd.get("repeat") ?? "")) back("The two passwords don't match.");
  const problem = passwordProblem(pw, u!.email);
  if (problem) back(problem);
  const first = !u!.passwordHash;
  await db.facilityUser.update({ where: { id: u!.id }, data: { passwordHash: await hashPassword(pw), linkTokenHash: null, linkExpiresAt: null, failedSignIns: 0, lockedUntil: null, lastSignInAt: new Date() } });
  await endAllMemberSessions("facility", [u!.id]); // sign out anywhere the old password was used
  await audit(`facility-user:${u!.id}`, first ? "facility.user.password-set" : "facility.user.password-reset", `facility-user:${u!.id}`);
  await startMemberSession("facility", u!.id);
  redirect("/facility");
}

// ---- Register a facility (staff approve it before it can post shifts) ----

const SETTINGS = Object.keys(SETTING_LABELS) as Setting[];

export async function facilityRegisterSendCode(fd: FormData) {
  const email = normaliseEmail(String(fd.get("email") ?? ""));
  if (!validEmail(email)) redirect(withMessage("/facility/register", { error: "Enter your work email address.", email }));
  if (await db.facilityUser.findUnique({ where: { email }, select: { id: true } })) {
    redirect(withMessage("/facility/login", { error: "That email already has a CareMatch account. Sign in, or choose \"Forgot your password?\".", email }));
  }
  const r = await sendCode("facility", email, "register your facility on CareMatch");
  if (!r.ok) redirect(withMessage("/facility/register", { error: r.error, email }));
  redirect(withMessage("/facility/register", { step: "code", c: r.codeId, d: r.demoCode }));
}

export async function facilityRegisterVerify(fd: FormData) {
  const codeId = String(fd.get("c") ?? "");
  const r = await verifyCode(codeId, "facility", String(fd.get("code") ?? ""));
  if (!r.ok) redirect(r.restart ? withMessage("/facility/register", { error: r.error }) : withMessage("/facility/register", { step: "code", c: codeId, error: r.error, d: demo(fd) }));
  redirect("/facility/register?step=details");
}

export async function facilityRegister(fd: FormData) {
  const proof = await readProof("facility");
  if (!proof) redirect(withMessage("/facility/register", { error: "That took a while, so please confirm your email again." }));
  const v = (k: string, max = 120) => String(fd.get(k) ?? "").trim().replace(/\s+/g, " ").slice(0, max);
  const org = v("org"), setting = v("setting") as Setting, suburb = v("suburb", 80), abnRaw = v("abn", 20), name = v("name", 80), mobileRaw = v("mobile", 20);
  const back = (error: string) => redirect(withMessage("/facility/register", { step: "details", error, org, setting, suburb, abn: abnRaw, name, mobile: mobileRaw }));
  if (org.length < 2) back("Enter your organisation or facility name.");
  if (!SETTINGS.includes(setting)) back("Choose the kind of care you provide.");
  if (suburb.length < 2) back("Enter the suburb or postcode of the facility.");
  const abn = abnRaw.replace(/\s/g, "");
  if (abn && !/^\d{11}$/.test(abn)) back("An ABN has 11 digits. Leave it blank if you don't have it handy.");
  if (name.length < 2) back("Enter your name.");
  const phone = normaliseMobile(mobileRaw);
  if (!phone) back("Enter an Australian mobile number, like 0412 345 678.");
  const pw = String(fd.get("password") ?? "");
  if (pw !== String(fd.get("repeat") ?? "")) back("The two passwords don't match.");
  const problem = passwordProblem(pw, proof!.email);
  if (problem) back(problem);
  if (await db.facilityUser.findUnique({ where: { email: proof!.email }, select: { id: true } })) {
    redirect(withMessage("/facility/login", { error: "That email already has an account. Sign in instead." }));
  }

  const { facility, owner } = await createFacility(
    { name: org, setting, suburb, abn: abn || null, phone },
    { name, email: proof!.email, phone, passwordHash: await hashPassword(pw) },
    "PENDING",
    `facility-user:${proof!.email}`,
  );
  await clearProof();
  await notifyAdmins(
    `New facility to approve: ${org}`,
    `${name} registered ${org} (${SETTING_LABELS[setting]}, ${suburb}) on CareMatch.\n\nApprove or decline it under Facilities in the RTO console. It can't post shifts until you approve it.`,
    "/rto/facilities",
  );
  await startMemberSession("facility", owner.id);
  await audit(`facility:${facility.id}`, "facility.user.password-set", `facility-user:${owner.id}`);
  redirect("/facility?registered=1");
}

// ---- The facility's own team ----

async function facilityAdmin() {
  const m = await getMember();
  if (m?.kind !== "facility" || !m.isAdmin) redirect("/facility");
  return m;
}

export async function addTeamMember(_: LinkState, fd: FormData): Promise<LinkState> {
  const me = await facilityAdmin();
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  const email = normaliseEmail(String(fd.get("email") ?? ""));
  const isAdmin = fd.get("isAdmin") === "on";
  const values = { name, email };
  if (name.length < 2) return { error: "Enter their name.", values };
  if (!validEmail(email)) return { error: "Enter a valid email address.", values };
  const existing = await db.facilityUser.findUnique({ where: { email } });
  if (existing && (existing.active || existing.facilityId !== me.facilityId)) return { error: "That email already has a CareMatch facility account.", values };
  const facility = await db.facility.findUniqueOrThrow({ where: { id: me.facilityId } });
  // Someone removed earlier and added back starts again with a new password.
  const u = existing
    ? await db.facilityUser.update({ where: { id: existing.id }, data: { name, isAdmin, active: true, passwordHash: null, failedSignIns: 0, lockedUntil: null, invitedBy: me.name } })
    : await db.facilityUser.create({ data: { facilityId: me.facilityId, name, email, isAdmin, invitedBy: me.name } });
  await audit(`facility:${me.facilityId}`, "facility.user.added", `facility-user:${u.id}`, { by: me.name, name, email, isAdmin });
  const link = await issuePasswordLink(u.id, "invite", `facility:${me.facilityId}`);
  const emailed = await emailPasswordLink(u, facility.name, link, "invite", me.name);
  revalidatePath("/facility/team");
  return { ok: `${name} is added.`, link, emailed };
}

export async function resendTeamLink(_: LinkState, fd: FormData): Promise<LinkState> {
  const me = await facilityAdmin();
  const u = await db.facilityUser.findUnique({ where: { id: String(fd.get("userId")) }, include: { facility: true } });
  if (!u || u.facilityId !== me.facilityId || !u.active) return { error: "That person is no longer on your team." };
  const kind = u.passwordHash ? "reset" : "invite";
  const link = await issuePasswordLink(u.id, kind, `facility:${me.facilityId}`);
  const emailed = await emailPasswordLink(u, u.facility.name, link, kind, me.name);
  return { ok: "New link made.", link, emailed };
}

export async function removeTeamMember(fd: FormData) {
  const me = await facilityAdmin();
  const id = String(fd.get("userId"));
  const u = await db.facilityUser.findUnique({ where: { id } });
  if (!u || u.facilityId !== me.facilityId) redirect("/facility/team");
  if (id === me.userId) redirect(withMessage("/facility/team", { error: "You can't remove yourself. Ask another admin on your team." }));
  if (u!.isAdmin && (await db.facilityUser.count({ where: { facilityId: me.facilityId, isAdmin: true, active: true, NOT: { id } } })) === 0) {
    redirect(withMessage("/facility/team", { error: "Keep at least one admin on your team." }));
  }
  await db.facilityUser.update({ where: { id }, data: { active: false, linkTokenHash: null, linkExpiresAt: null } });
  await endAllMemberSessions("facility", [id]);
  await audit(`facility:${me.facilityId}`, "facility.user.removed", `facility-user:${id}`, { by: me.name, name: u!.name });
  redirect(withMessage("/facility/team", { ok: `${u!.name} can no longer sign in.` }));
}
