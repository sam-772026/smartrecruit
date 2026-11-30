import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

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
  return s;
}

export async function setSession(s: Session) {
  (await cookies()).set(COOKIE, `${s.kind}:${s.id}`, { httpOnly: true, sameSite: "lax", path: "/" });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}
