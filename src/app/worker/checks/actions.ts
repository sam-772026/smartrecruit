"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS, type CredentialType } from "@/lib/compliance";
import { WORKER_ADDABLE, normaliseNumber, validateCheck } from "@/lib/integrations/checks";
import { openTask } from "@/lib/review";
import { parseSydneyLocal } from "@/lib/time";

export async function addCheck(formData: FormData) {
  const s = await requireSession("worker");
  const type = String(formData.get("type")) as CredentialType;
  if (!WORKER_ADDABLE.includes(type)) redirect("/worker?tab=wallet");
  const number = normaliseNumber(String(formData.get("number") ?? ""));
  const exp = String(formData.get("expiresAt") ?? "");
  const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(exp) ? parseSydneyLocal(`${exp}T23:59`) : null;
  const errors = validateCheck(type, { number, expiresAt }, new Date());
  if (formData.get("consent") !== "on") errors.push("Tick the box so we can check it with the issuing body.");
  if (errors.length) redirect(`/worker/checks?type=${type}&error=${encodeURIComponent(errors.join(" "))}`);
  // One pending submission per type: a resubmission replaces the earlier one.
  const pending = await db.credential.findMany({ where: { workerId: s.id, type, status: "PENDING" } });
  for (const p of pending) {
    await db.reviewTask.updateMany({ where: { kind: "CREDENTIAL", subjectId: p.id, status: "OPEN" }, data: { status: "DONE", outcome: "replaced", closedBy: `worker:${s.id}`, closedAt: new Date() } });
    await db.credential.delete({ where: { id: p.id } });
  }
  const c = await db.credential.create({
    data: { workerId: s.id, type, status: "PENDING", number, expiresAt, state: type === "WWCC" ? "NSW" : null, addedBy: "worker" },
  });
  await openTask(db, "CREDENTIAL", c.id, s.id, `New ${CREDENTIAL_LABELS[type]} to verify`);
  await audit(`worker:${s.id}`, "credential.submitted", `credential:${c.id}`, { type });
  redirect(`/worker/checks?type=${type}&sent=1`);
}
