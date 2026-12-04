import "server-only";
import type { Setting } from "@prisma/client";
import { db } from "./db";
import { audit } from "./data";
import { emailEnabled, sendEmails } from "./email";
import { placeOrCampus } from "./geocode";
import { endAllMemberSessions } from "./member";
import { INVITE_DAYS, RESET_HOURS, newLinkToken, sha256 } from "./member-auth";

/**
 * Facility accounts. A facility either registers itself (and waits for RTO staff to approve it) or
 * is added by staff, who send its contact an invite link. Each team member signs in with their own
 * email and password; the same kind of link sets a first password and resets a forgotten one.
 */

export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const passwordLinkUrl = (token: string) => `${appUrl()}/facility/password/${token}`;

/** A new invite or reset link for this person. Any earlier link stops working. */
export async function issuePasswordLink(userId: string, kind: "invite" | "reset", actor: string): Promise<string> {
  const token = newLinkToken();
  const ms = kind === "invite" ? INVITE_DAYS * 86_400_000 : RESET_HOURS * 3_600_000;
  await db.facilityUser.update({ where: { id: userId }, data: { linkTokenHash: sha256(token), linkExpiresAt: new Date(Date.now() + ms) } });
  await audit(actor, kind === "invite" ? "facility.user.invite-link" : "facility.user.reset-link", `facility-user:${userId}`);
  return passwordLinkUrl(token);
}

/** Emails the link when the server can send email. Returns whether it went. */
export async function emailPasswordLink(to: { name: string; email: string }, facilityName: string, url: string, kind: "invite" | "reset", from?: string): Promise<boolean> {
  if (!emailEnabled()) return false;
  const first = to.name.split(" ")[0];
  const text =
    kind === "invite"
      ? `Hi ${first},\n\n${from ? `${from} has` : "We've"} set up a CareMatch account for you at ${facilityName}, so you can post shifts and book trained, checked care workers.\n\nChoose your password here (the link works for ${INVITE_DAYS} days):\n${url}\n\nAfter that, sign in at ${appUrl()}/facility/login with this email address.\n`
      : `Hi ${first},\n\nSomeone asked to reset the password for your CareMatch account at ${facilityName}.\n\nChoose a new password here (the link works for ${RESET_HOURS} hours):\n${url}\n\nIf it wasn't you, ignore this email and your password stays the same.\n`;
  const sent = await sendEmails([{ to: to.email, subject: kind === "invite" ? `Your CareMatch account at ${facilityName}` : "Reset your CareMatch password", text }]);
  return sent === 1;
}

export async function findUserByLinkToken(token: string) {
  if (!/^[\w-]{16,64}$/.test(token)) return null;
  const u = await db.facilityUser.findUnique({ where: { linkTokenHash: sha256(token) }, include: { facility: true } });
  if (!u || !u.active || !u.linkExpiresAt || u.linkExpiresAt < new Date()) return null;
  if (u.facility.status === "DECLINED" || u.facility.status === "PAUSED") return null;
  return u;
}

export type NewFacility = { name: string; setting: Setting; suburb: string; abn: string | null; phone: string | null };

/** Creates a facility and its first team member (an admin of the facility's team). */
export async function createFacility(f: NewFacility, owner: { name: string; email: string; phone: string | null; passwordHash: string | null }, status: "PENDING" | "APPROVED", actor: string) {
  const place = await placeOrCampus(f.suburb);
  const facility = await db.facility.create({
    data: {
      name: f.name, setting: f.setting, suburb: f.suburb, lat: place.lat, lng: place.lng, abn: f.abn, phone: f.phone, status,
      residentLanguages: [], culturalNeeds: [],
      ...(status === "APPROVED" ? { reviewedBy: actor, reviewedAt: new Date() } : {}),
      users: { create: { name: owner.name, email: owner.email, phone: owner.phone, passwordHash: owner.passwordHash, isAdmin: true, invitedBy: status === "APPROVED" ? actor : null } },
    },
    include: { users: true },
  });
  await audit(actor, status === "PENDING" ? "facility.registered" : "facility.added", `facility:${facility.id}`, { name: f.name, placeFound: place.found });
  return { facility, owner: facility.users[0] };
}

/** Staff approve, decline, pause or restore a facility. Declined and paused facilities are signed out. */
export async function setFacilityStatus(facilityId: string, status: "APPROVED" | "DECLINED" | "PAUSED", actor: string, note?: string) {
  const f = await db.facility.update({
    where: { id: facilityId },
    data: { status, reviewedBy: actor, reviewedAt: new Date(), reviewNote: note || null },
    include: { users: { where: { active: true } } },
  });
  if (status !== "APPROVED") await endAllMemberSessions("facility", f.users.map((u) => u.id));
  await audit(actor, `facility.${status.toLowerCase()}`, `facility:${f.id}`, { name: f.name, note: note || undefined });
  if (emailEnabled() && f.users.length) {
    const text =
      status === "APPROVED"
        ? `Good news: ${f.name} is approved on CareMatch. You can now post shifts and book workers.\n\nSign in at ${appUrl()}/facility/login\n`
        : status === "DECLINED"
          ? `Thanks for registering ${f.name} with CareMatch. We weren't able to approve it this time.${note ? `\n\n${note}` : ""}\n\nReply to this email if you have any questions.\n`
          : null;
    if (text) await sendEmails(f.users.map((u) => ({ to: u.email, subject: status === "APPROVED" ? `${f.name} is approved on CareMatch` : `Your CareMatch registration for ${f.name}`, text })));
  }
  return f;
}
