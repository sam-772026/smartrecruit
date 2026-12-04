"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { getSession } from "@/lib/session";
import { WORKER_CONSENT_STATEMENT, noticeVersion } from "@/content/privacy";
import { privacyFacts } from "@/lib/privacy";

/** Records the worker's agreement to the privacy notice, with the time and the version they saw. */
export async function agreePrivacy(fd: FormData) {
  const s = await getSession();
  if (!s || s.kind !== "worker") redirect("/");
  if (fd.get("consent") !== "on") redirect("/worker/privacy?first=1&error=1");
  const version = noticeVersion(privacyFacts());
  const at = new Date();
  await db.worker.update({ where: { id: s.id }, data: { privacyConsentAt: at, privacyConsentVersion: version } });
  await audit(`worker:${s.id}`, "worker.privacy.consented", `worker:${s.id}`, { version, statement: WORKER_CONSENT_STATEMENT, at: at.toISOString() });
  redirect("/worker");
}
