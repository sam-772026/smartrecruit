"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Setting } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { actorName } from "@/lib/staff";
import { sendEmails } from "@/lib/email";
import { CAMPUS } from "@/lib/geocode";
import { normaliseEmail, validEmail } from "@/lib/staff-auth";
import { withMessage } from "@/lib/member-auth";
import { appUrl, createFacility, emailPasswordLink, issuePasswordLink, setFacilityStatus } from "@/lib/facility-accounts";
import { endAllMemberSessions } from "@/lib/member";
import { SETTING_LABELS } from "@/lib/compliance";
import type { LinkState } from "@/app/facility-auth-actions";

async function staff() {
  const s = await requireSession("rto");
  return actorName(`rto:${s.id}`);
}

// ---- Students who signed up but didn't match a record on their own ----

async function openSignup(id: string) {
  const su = await db.studentSignup.findUnique({ where: { id } });
  if (!su || su.status !== "PENDING") redirect(withMessage("/rto/signups", { error: "That sign-up has already been dealt with." }));
  return su!;
}

async function welcome(email: string, name: string) {
  await sendEmails([{
    to: email,
    subject: "You're in: welcome to CareMatch",
    text: `Hi ${name.split(" ")[0]},\n\nWe've checked your details and your CareMatch account is ready.\n\nSign in at ${appUrl()}/join with this email address. We'll send you a code each time; there's no password.\n`,
  }]);
}

/** Links the sign-up to an existing student record (for example one imported from VETtrak). */
export async function approveSignupLink(fd: FormData) {
  const who = await staff();
  const su = await openSignup(String(fd.get("signupId")));
  const w = await db.worker.findUnique({ where: { id: String(fd.get("workerId")) } });
  if (!w) redirect(withMessage("/rto/signups", { error: "That student record no longer exists." }));
  const clash = await db.worker.findUnique({ where: { email: su.email }, select: { id: true } });
  if (clash && clash.id !== w!.id) redirect(withMessage("/rto/signups", { error: `Another student record already uses ${su.email}.` }));
  // Anyone signed in to that record before (for example with an old email) is signed out.
  if (w!.signedUpAt) await endAllMemberSessions("worker", [w!.id]);
  await db.$transaction([
    db.worker.update({
      where: { id: w!.id },
      data: {
        email: su.email, phone: su.phone, signedUpAt: new Date(), privacyConsentAt: su.consentAt, privacyConsentVersion: su.consentVersion,
        ...(w!.dateOfBirth ? {} : { dateOfBirth: su.dateOfBirth }),
      },
    }),
    db.studentSignup.update({ where: { id: su.id }, data: { status: "APPROVED", workerId: w!.id, decidedBy: who, decidedAt: new Date() } }),
  ]);
  await audit(who, "student.signup-approved", `worker:${w!.id}`, { signupId: su.id, linkedTo: w!.name });
  await welcome(su.email, su.name);
  redirect(withMessage("/rto/signups", { ok: `${su.name} is linked to ${w!.name}'s record and can sign in now.` }));
}

/** Makes a new student record from the sign-up, for someone who isn't in the import yet. */
export async function approveSignupNew(fd: FormData) {
  const who = await staff();
  const su = await openSignup(String(fd.get("signupId")));
  if (await db.worker.findUnique({ where: { email: su.email }, select: { id: true } })) redirect(withMessage("/rto/signups", { error: `A student record already uses ${su.email}. Link to it instead.` }));
  const idFree = su.studentId ? !(await db.worker.findUnique({ where: { studentId: su.studentId }, select: { id: true } })) : false;
  const w = await db.worker.create({
    data: {
      name: su.name, email: su.email, phone: su.phone, studentId: idFree ? su.studentId : null, dateOfBirth: su.dateOfBirth,
      suburb: "", lat: CAMPUS.lat, lng: CAMPUS.lng, signedUpAt: new Date(), privacyConsentAt: su.consentAt, privacyConsentVersion: su.consentVersion,
    },
  });
  await db.studentSignup.update({ where: { id: su.id }, data: { status: "APPROVED", workerId: w.id, decidedBy: who, decidedAt: new Date() } });
  await audit(who, "student.signup-approved", `worker:${w.id}`, { signupId: su.id, newRecord: true });
  await welcome(su.email, su.name);
  redirect(withMessage("/rto/signups", { ok: `${su.name} is added and can sign in now.${su.studentId && !idFree ? " Their student ID is already on another record, so it wasn't saved." : ""}` }));
}

export async function declineSignup(fd: FormData) {
  const who = await staff();
  const su = await openSignup(String(fd.get("signupId")));
  const note = String(fd.get("note") ?? "").trim().slice(0, 500) || null;
  await db.studentSignup.update({ where: { id: su.id }, data: { status: "DECLINED", decidedBy: who, decidedAt: new Date(), note } });
  await audit(who, "student.signup-declined", `signup:${su.id}`, { note });
  await sendEmails([{
    to: su.email,
    subject: "Your CareMatch sign-up",
    text: `Hi ${su.name.split(" ")[0]},\n\nWe couldn't match your CareMatch sign-up to a student record.${note ? `\n\n${note}` : ""}\n\nIf you think that's a mistake, reply to this email or ask at your campus.\n`,
  }]);
  redirect(withMessage("/rto/signups", { ok: `Declined ${su.name}'s sign-up.` }));
}

// ---- Facilities ----

export async function reviewFacility(fd: FormData) {
  const who = await staff();
  const id = String(fd.get("facilityId"));
  const to = String(fd.get("status"));
  if (to !== "APPROVED" && to !== "DECLINED" && to !== "PAUSED") redirect("/rto/facilities");
  const f = await setFacilityStatus(id, to as "APPROVED" | "DECLINED" | "PAUSED", who, String(fd.get("note") ?? "").trim().slice(0, 500));
  const said = { APPROVED: "approved and can post shifts", DECLINED: "declined", PAUSED: "paused: its team can't sign in" }[to as "APPROVED"];
  redirect(withMessage("/rto/facilities", { ok: `${f.name} is ${said}.` }));
}

const SETTINGS = Object.keys(SETTING_LABELS) as Setting[];

/** Staff add a facility and invite its contact, who sets their own password from the link. */
export async function addFacility(_: LinkState, fd: FormData): Promise<LinkState> {
  const who = await staff();
  const v = (k: string, max = 120) => String(fd.get(k) ?? "").trim().replace(/\s+/g, " ").slice(0, max);
  const values = { org: v("org"), setting: v("setting"), suburb: v("suburb", 80), name: v("name", 80), email: normaliseEmail(v("email", 200)) };
  if (values.org.length < 2) return { error: "Enter the facility's name.", values };
  if (!SETTINGS.includes(values.setting as Setting)) return { error: "Choose the kind of care.", values };
  if (values.suburb.length < 2) return { error: "Enter the suburb or postcode.", values };
  if (values.name.length < 2) return { error: "Enter the contact's name.", values };
  if (!validEmail(values.email)) return { error: "Enter the contact's work email.", values };
  if (await db.facilityUser.findUnique({ where: { email: values.email }, select: { id: true } })) return { error: "That email already has a facility account.", values };
  const { facility, owner } = await createFacility(
    { name: values.org, setting: values.setting as Setting, suburb: values.suburb, abn: null, phone: null },
    { name: values.name, email: values.email, phone: null, passwordHash: null },
    "APPROVED",
    who,
  );
  const link = await issuePasswordLink(owner.id, "invite", who);
  const emailed = await emailPasswordLink(owner, facility.name, link, "invite", who);
  revalidatePath("/rto/facilities");
  return { ok: `${facility.name} is added.`, link, emailed };
}

/** A new invite (no password yet) or reset link for one facility team member. */
export async function facilityUserLink(_: LinkState, fd: FormData): Promise<LinkState> {
  const who = await staff();
  const u = await db.facilityUser.findUnique({ where: { id: String(fd.get("userId")) }, include: { facility: true } });
  if (!u || !u.active) return { error: "Not found" };
  const kind = u.passwordHash ? "reset" : "invite";
  const link = await issuePasswordLink(u.id, kind, who);
  const emailed = await emailPasswordLink(u, u.facility.name, link, kind, who);
  return { ok: "New link made.", link, emailed };
}

/** The first contact for a facility that has no one who can sign in (for example one added before sign-ins existed). */
export async function addFacilityContact(_: LinkState, fd: FormData): Promise<LinkState> {
  const who = await staff();
  const facility = await db.facility.findUnique({ where: { id: String(fd.get("facilityId")) } });
  if (!facility) return { error: "That facility no longer exists." };
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  const email = normaliseEmail(String(fd.get("email") ?? ""));
  const values = { name, email };
  if (name.length < 2) return { error: "Enter their name.", values };
  if (!validEmail(email)) return { error: "Enter a valid email address.", values };
  if (await db.facilityUser.findUnique({ where: { email }, select: { id: true } })) return { error: "That email already has a facility account.", values };
  const u = await db.facilityUser.create({ data: { facilityId: facility.id, name, email, isAdmin: true, invitedBy: who } });
  await audit(who, "facility.user.added", `facility-user:${u.id}`, { facility: facility.name, name, email });
  const link = await issuePasswordLink(u.id, "invite", who);
  const emailed = await emailPasswordLink(u, facility.name, link, "invite", who);
  revalidatePath("/rto/facilities");
  return { ok: `${name} is invited.`, link, emailed };
}
