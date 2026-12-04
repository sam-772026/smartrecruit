import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { needsPrivacyConsent } from "@/content/privacy";
import { privacyFacts } from "./privacy";

/**
 * Demo sign-in. The pilot replaces this with a one-time code by SMS or email for workers
 * and work-account sign-in for facility, RTO and ops staff (milestone 5).
 */
export type Session = { kind: "worker" | "facility" | "rto" | "ops"; id: string };

const COOKIE = "cm_demo";

export async function getSession(): Promise<Session | null> {
  const v = (await cookies()).get(COOKIE)?.value;
  if (!v) return null;
  const [kind, id] = v.split(":");
  if (kind !== "worker" && kind !== "facility" && kind !== "rto" && kind !== "ops") return null;
  return { kind, id };
}

export async function requireSession(kind: Session["kind"]): Promise<Session> {
  const s = await getSession();
  if (!s || s.kind !== kind) redirect("/");
  // Workers agree to the privacy notice before anything else in the app.
  if (kind === "worker") {
    const w = await db.worker.findUnique({ where: { id: s.id }, select: { privacyConsentAt: true, privacyConsentVersion: true } });
    if (!w) redirect("/");
    if (needsPrivacyConsent(w, privacyFacts())) redirect("/worker/privacy?first=1");
  }
  return s;
}

export async function setSession(s: Session) {
  (await cookies()).set(COOKIE, `${s.kind}:${s.id}`, { httpOnly: true, sameSite: "lax", path: "/" });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}
