"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { ReferenceForm, linkState } from "@/lib/references";
import { findByToken } from "@/lib/reference-store";

export async function submitReference(formData: FormData) {
  const token = String(formData.get("token"));
  const ref = await findByToken(token);
  if (!ref || linkState(ref, new Date()) !== "open") redirect(`/reference/${token}`);
  const parsed = ReferenceForm.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/reference/${token}?error=${encodeURIComponent(parsed.error.issues[0].message)}`);
  const d = parsed.data;
  // The status guard makes the link single-use even if two submits race.
  const updated = await db.placementReference.updateMany({
    where: { id: ref.id, status: "REQUESTED" },
    data: {
      status: "SUBMITTED", reliability: d.reliability, careQuality: d.careQuality, teamwork: d.teamwork, communication: d.communication,
      wouldRehire: d.wouldRehire, comment: d.comment || null, supervisorRole: d.supervisorRole, submittedAt: new Date(), tokenHash: null,
    },
  });
  if (updated.count) {
    await db.notification.create({
      data: { workerId: ref.workerId, kind: "reference", title: "Placement reference received", body: `${ref.supervisorName} at ${ref.facilityName} has sent your reference.`, link: "/worker/reference" },
    });
    await audit(`supervisor:${ref.supervisorEmail}`, "reference.submitted", `worker:${ref.workerId}`);
  }
  redirect(`/reference/done`);
}

export async function declineReference(formData: FormData) {
  const token = String(formData.get("token"));
  const ref = await findByToken(token);
  if (!ref || linkState(ref, new Date()) !== "open") redirect(`/reference/${token}`);
  await db.placementReference.updateMany({ where: { id: ref.id, status: "REQUESTED" }, data: { status: "DECLINED", tokenHash: null } });
  await audit(`supervisor:${ref.supervisorEmail}`, "reference.declined", `worker:${ref.workerId}`);
  redirect(`/reference/done?declined=1`);
}
