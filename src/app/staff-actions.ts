"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { clientIp, endSession, getStaff, requireAdmin, requireStaff, startSession } from "@/lib/staff";
import { afterFailure, dummyHash, hashPassword, normaliseEmail, passwordProblem, safeNext, tempPassword, validEmail, verifyPassword } from "@/lib/staff-auth";

export type FormState = { error?: string; ok?: string; password?: string; forName?: string; email?: string; name?: string } | undefined;

// A second brake besides the per-account pause: many wrong passwords from one address.
const ipFails = new Map<string, { n: number; until: number }>();
const IP_LIMIT = 20, IP_WINDOW = 15 * 60_000;

export async function signInStaff(_: FormState, fd: FormData): Promise<FormState> {
  const email = normaliseEmail(String(fd.get("email") ?? ""));
  const password = String(fd.get("password") ?? "");
  const ip = (await clientIp()) ?? "unknown";
  const now = Date.now();
  const f = ipFails.get(ip);
  if (f && f.until > now && f.n >= IP_LIMIT) return { error: "Too many attempts from this connection. Wait 15 minutes and try again.", email };
  const fail = async (staffId: string | null, why: string) => {
    const cur = ipFails.get(ip);
    ipFails.set(ip, cur && cur.until > now ? { n: cur.n + 1, until: cur.until } : { n: 1, until: now + IP_WINDOW });
    await db.auditEvent.create({ data: { actor: "sign-in", action: "staff.sign-in-failed", subject: staffId ? `staff:${staffId}` : "unknown", detail: { email: email.slice(0, 200), why }, ip } });
  };

  const user = email ? await db.staffUser.findUnique({ where: { email } }) : null;
  if (!user || !user.active) {
    await verifyPassword(password, await dummyHash());
    await fail(user?.id ?? null, user ? "inactive" : "unknown email");
    return { error: "That email and password don't match an active account.", email };
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await fail(user.id, "paused");
    return { error: "Too many wrong passwords, so this account is paused for 15 minutes. Try again later, or ask an admin to reset your password.", email };
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    await db.staffUser.update({ where: { id: user.id }, data: afterFailure(user.failedSignIns) });
    await fail(user.id, "wrong password");
    return { error: "That email and password don't match an active account.", email };
  }
  await db.staffUser.update({ where: { id: user.id }, data: { failedSignIns: 0, lockedUntil: null, lastSignInAt: new Date() } });
  await startSession(user.id);
  await db.auditEvent.create({ data: { actor: user.name, action: "staff.signed-in", subject: `staff:${user.id}`, staffId: user.id, staffName: user.name, ip } });
  redirect(user.mustChangePassword ? "/account?first=1" : safeNext(fd.get("next")));
}

export async function signOutStaff() {
  const s = await getStaff();
  if (s) await audit(s.name, "staff.signed-out", `staff:${s.id}`);
  await endSession();
  redirect("/login");
}

export async function changePassword(_: FormState, fd: FormData): Promise<FormState> {
  const s = await requireStaff();
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const user = await db.staffUser.findUniqueOrThrow({ where: { id: s.id } });
  if (!(await verifyPassword(current, user.passwordHash))) return { error: "Your current password isn't right." };
  if (next !== String(fd.get("repeat") ?? "")) return { error: "The new passwords don't match." };
  if (next === current) return { error: "Choose a password different from the current one." };
  const problem = passwordProblem(next, user.email);
  if (problem) return { error: problem };
  await db.staffUser.update({ where: { id: s.id }, data: { passwordHash: await hashPassword(next), mustChangePassword: false } });
  // Sign out every other browser that had the old password.
  await db.staffSession.deleteMany({ where: { staffId: s.id, NOT: { id: s.sessionId } } });
  await audit(s.name, "staff.password-changed", `staff:${s.id}`);
  if (s.mustChangePassword) redirect("/");
  return { ok: "Password changed. Any other browsers you were signed in on have been signed out." };
}

// ---- Admin: staff accounts ----

export async function addStaff(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  const email = normaliseEmail(String(fd.get("email") ?? ""));
  const isAdmin = fd.get("isAdmin") === "on";
  if (name.length < 2) return { error: "Enter their name.", name, email };
  if (!validEmail(email)) return { error: "Enter a valid email address.", name, email };
  if (await db.staffUser.findUnique({ where: { email } })) return { error: "There is already an account with that email.", name, email };
  const password = tempPassword();
  const u = await db.staffUser.create({ data: { name, email, isAdmin, passwordHash: await hashPassword(password), mustChangePassword: true } });
  await audit(admin.name, "staff.added", `staff:${u.id}`, { name, email, isAdmin });
  revalidatePath("/rto/team");
  return { ok: `Account made for ${name}.`, password, forName: name };
}

export async function resetStaffPassword(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const u = await db.staffUser.findUnique({ where: { id: String(fd.get("staffId")) } });
  if (!u) return { error: "That account no longer exists." };
  const password = tempPassword();
  await db.$transaction([
    db.staffUser.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true, failedSignIns: 0, lockedUntil: null } }),
    db.staffSession.deleteMany({ where: { staffId: u.id } }),
  ]);
  await audit(admin.name, "staff.password-reset", `staff:${u.id}`, { name: u.name });
  revalidatePath("/rto/team");
  return { ok: `New temporary password for ${u.name}.`, password, forName: u.name };
}

async function activeAdmins(exceptId: string) {
  return db.staffUser.count({ where: { isAdmin: true, active: true, NOT: { id: exceptId } } });
}

export async function setStaffActive(fd: FormData) {
  const admin = await requireAdmin();
  const id = String(fd.get("staffId"));
  const active = fd.get("active") === "1";
  const u = await db.staffUser.findUniqueOrThrow({ where: { id } });
  if (!active && id === admin.id) redirect("/rto/team?error=" + encodeURIComponent("You can't switch off your own account."));
  if (!active && u.isAdmin && (await activeAdmins(id)) === 0) redirect("/rto/team?error=" + encodeURIComponent("Keep at least one admin."));
  await db.$transaction([
    db.staffUser.update({ where: { id }, data: { active } }),
    ...(active ? [] : [db.staffSession.deleteMany({ where: { staffId: id } })]),
  ]);
  await audit(admin.name, active ? "staff.reactivated" : "staff.deactivated", `staff:${id}`, { name: u.name });
  revalidatePath("/rto/team");
}

export async function setStaffAdmin(fd: FormData) {
  const admin = await requireAdmin();
  const id = String(fd.get("staffId"));
  const isAdmin = fd.get("isAdmin") === "1";
  const u = await db.staffUser.findUniqueOrThrow({ where: { id } });
  if (!isAdmin && (await activeAdmins(id)) === 0) redirect("/rto/team?error=" + encodeURIComponent("Keep at least one admin."));
  await db.staffUser.update({ where: { id }, data: { isAdmin } });
  await audit(admin.name, isAdmin ? "staff.made-admin" : "staff.admin-removed", `staff:${id}`, { name: u.name });
  revalidatePath("/rto/team");
}
