import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { SESSION_HOURS, STAFF_COOKIE, hashToken, newToken } from "./staff-auth";

export type Staff = { id: string; email: string; name: string; isAdmin: boolean; mustChangePassword: boolean; sessionId: string };

/** The signed-in staff member for this request, or null. Looked up once per request. */
export const getStaff = cache(async (): Promise<Staff | null> => {
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  if (!token) return null;
  const s = await db.staffSession.findUnique({ where: { tokenHash: hashToken(token) }, include: { staff: true } });
  if (!s || s.expiresAt < new Date() || !s.staff.active) return null;
  const { id, email, name, isAdmin, mustChangePassword } = s.staff;
  return { id, email, name, isAdmin, mustChangePassword, sessionId: s.id };
});

export async function requireStaff(): Promise<Staff> {
  const s = await getStaff();
  if (!s) redirect("/login");
  return s;
}

export async function requireAdmin(): Promise<Staff> {
  const s = await requireStaff();
  if (!s.isAdmin) redirect("/?denied=1");
  return s;
}

/** Who to record as having done something: the staff member's name, or the fallback outside a staff sign-in. */
export async function actorName(fallback: string): Promise<string> {
  return (await getStaff())?.name ?? fallback;
}

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  // Traefik and Caddy both set X-Forwarded-For; the left-most entry is the browser.
  return h.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 64) || h.get("x-real-ip")?.slice(0, 64) || null;
}

export async function startSession(staffId: string) {
  const token = newToken();
  const h = await headers();
  await db.staffSession.create({
    data: { tokenHash: hashToken(token), staffId, expiresAt: new Date(Date.now() + SESSION_HOURS * 3600_000), ip: await clientIp(), userAgent: h.get("user-agent")?.slice(0, 300) ?? null },
  });
  // Tidy away expired sessions now and then.
  await db.staffSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  (await cookies()).set(STAFF_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !process.env.ALLOW_HTTP_COOKIES,
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(STAFF_COOKIE)?.value;
  if (token) await db.staffSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(STAFF_COOKIE);
  jar.delete("cm_demo");
}
