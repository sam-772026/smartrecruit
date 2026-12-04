import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { db } from "./db";
import { clientIp } from "./staff";
import { hashToken, newToken } from "./staff-auth";
import { FACILITY_SESSION_HOURS, MEMBER_COOKIE, WORKER_SESSION_DAYS } from "./member-auth";

/**
 * Signed-in students, graduates and facility team members. Staff sign in separately (staff.ts).
 * A worker session's subject is the Worker; a facility session's subject is the FacilityUser.
 */
export type Member =
  | { kind: "worker"; workerId: string; sessionId: string }
  | { kind: "facility"; userId: string; facilityId: string; name: string; isAdmin: boolean; sessionId: string };

export const getMember = cache(async (): Promise<Member | null> => {
  const token = (await cookies()).get(MEMBER_COOKIE)?.value;
  if (!token) return null;
  const s = await db.memberSession.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!s || s.expiresAt < new Date()) return null;
  if (s.kind === "worker") {
    const w = await db.worker.findUnique({ where: { id: s.subjectId }, select: { id: true } });
    return w ? { kind: "worker", workerId: w.id, sessionId: s.id } : null;
  }
  if (s.kind === "facility") {
    const u = await db.facilityUser.findUnique({ where: { id: s.subjectId }, include: { facility: { select: { status: true } } } });
    if (!u || !u.active || !u.passwordHash || u.facility.status === "DECLINED" || u.facility.status === "PAUSED") return null;
    return { kind: "facility", userId: u.id, facilityId: u.facilityId, name: u.name, isAdmin: u.isAdmin, sessionId: s.id };
  }
  return null;
});

export async function startMemberSession(kind: "worker" | "facility", subjectId: string) {
  const token = newToken();
  const h = await headers();
  const ms = kind === "worker" ? WORKER_SESSION_DAYS * 86_400_000 : FACILITY_SESSION_HOURS * 3_600_000;
  await db.memberSession.create({
    data: { tokenHash: hashToken(token), kind, subjectId, expiresAt: new Date(Date.now() + ms), ip: await clientIp(), userAgent: h.get("user-agent")?.slice(0, 300) ?? null },
  });
  await db.memberSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  const jar = await cookies();
  jar.delete("cm_demo"); // a staff "view as" choice never mixes with a real sign-in
  jar.set(MEMBER_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !process.env.ALLOW_HTTP_COOKIES,
    path: "/",
    maxAge: ms / 1000,
  });
}

export async function endMemberSession() {
  const jar = await cookies();
  const token = jar.get(MEMBER_COOKIE)?.value;
  if (token) await db.memberSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(MEMBER_COOKIE);
}

/** Signs a person out everywhere, e.g. after a password reset or when staff switch off access. */
export async function endAllMemberSessions(kind: "worker" | "facility", subjectIds: string[]) {
  if (subjectIds.length) await db.memberSession.deleteMany({ where: { kind, subjectId: { in: subjectIds } } });
}
