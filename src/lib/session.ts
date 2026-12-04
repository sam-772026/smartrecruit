import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { needsPrivacyConsent } from "@/content/privacy";
import { privacyFacts } from "./privacy";
import { getMember } from "./member";
import { getStaff } from "./staff";

/**
 * Who is using the worker app, facility portal, RTO console or ops queue.
 *
 * Students, graduates and facility team members sign in themselves (member.ts). Signed-in staff can
 * also open any of those views to check what people see ("Switch view" on the staff home page);
 * that choice is kept in the cm_demo cookie and only counts while a staff sign-in is active.
 */
export type Session = {
  kind: "worker" | "facility" | "rto" | "ops";
  id: string;
  /** The facility team member, for a facility that signed in itself. */
  userId?: string;
  via: "member" | "staff";
};

const COOKIE = "cm_demo";

export const getSession = cache(async (): Promise<Session | null> => {
  const m = await getMember();
  if (m) return m.kind === "worker" ? { kind: "worker", id: m.workerId, via: "member" } : { kind: "facility", id: m.facilityId, userId: m.userId, via: "member" };
  if (!(await getStaff())) return null;
  const v = (await cookies()).get(COOKIE)?.value;
  if (!v) return null;
  const [kind, id] = v.split(":");
  if (kind !== "worker" && kind !== "facility" && kind !== "rto" && kind !== "ops") return null;
  return { kind, id, via: "staff" };
});

export async function requireSession(kind: Session["kind"]): Promise<Session> {
  // The RTO console and ops queue are for staff. Any signed-in staff member may open them, whatever
  // view they last picked on the home page (or none, e.g. after reopening the browser or coming in
  // through Staff accounts).
  if (kind === "rto" || kind === "ops") {
    const staff = await getStaff();
    if (!staff) redirect(`/login`);
    const picked = await getSession();
    return picked?.kind === kind && picked.via === "staff" ? picked : { kind, id: kind === "rto" ? "rto" : staff.name, via: "staff" };
  }
  const s = await getSession();
  if (!s || s.kind !== kind) {
    const staff = await getStaff();
    redirect(s?.via === "member" ? `/${s.kind}` : staff ? "/" : kind === "worker" ? "/join" : kind === "facility" ? "/facility/login" : "/login");
  }
  // Workers agree to the privacy notice before anything else in the app.
  if (kind === "worker") {
    const w = await db.worker.findUnique({ where: { id: s.id }, select: { privacyConsentAt: true, privacyConsentVersion: true } });
    if (!w) redirect("/");
    if (needsPrivacyConsent(w, privacyFacts())) redirect("/worker/privacy?first=1");
  }
  return s;
}

/** Posting and booking wait until RTO staff approve a facility that registered itself. */
export async function requireApprovedFacility() {
  const s = await requireSession("facility");
  const facility = await db.facility.findUniqueOrThrow({ where: { id: s.id } });
  if (facility.status !== "APPROVED") redirect("/facility");
  return { s, facility };
}

/** Staff "view as": only while signed in as staff. */
export async function setSession(s: Pick<Session, "kind" | "id">) {
  (await cookies()).set(COOKIE, `${s.kind}:${s.id}`, { httpOnly: true, sameSite: "lax", path: "/" });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}
