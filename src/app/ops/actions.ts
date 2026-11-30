"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS } from "@/lib/compliance";
import { CHECK_RULES, normaliseNumber } from "@/lib/integrations/checks";
import { credentialDecisionErrors, interviewDecisionErrors, type CredentialDecision, type ReviewBand } from "@/lib/ops";
import { BAND_LABELS } from "@/lib/ai/rubric";
import { parseSydneyLocal } from "@/lib/time";
import { deleteVideoRecord } from "@/lib/screening";

const back = (id: string, params: Record<string, string>) => redirect(`/ops/task/${id}?${new URLSearchParams(params)}`);

async function openTaskFor(id: string, me: string) {
  const t = await db.reviewTask.findUnique({ where: { id } });
  if (!t || t.status !== "OPEN") redirect("/ops?gone=1");
  if (t.claimedBy && t.claimedBy !== me) back(id, { error: `${t.claimedBy} is working on this one.` });
  return t;
}

async function close(id: string, me: string, outcome: string, note: string | null) {
  await db.reviewTask.update({ where: { id }, data: { status: "DONE", outcome, note, closedBy: me, closedAt: new Date(), claimedBy: me } });
}

const notify = (workerId: string, title: string, body: string, link = "/worker?tab=wallet") =>
  db.notification.create({ data: { workerId, kind: "check", title, body, link } });

export async function claimTask(formData: FormData) {
  const s = await requireSession("ops");
  const id = String(formData.get("taskId"));
  const t = await openTaskFor(id, s.id);
  if (!t.claimedBy) await db.reviewTask.update({ where: { id }, data: { claimedBy: s.id, claimedAt: new Date() } });
  redirect(`/ops/task/${id}`);
}

export async function releaseTask(formData: FormData) {
  const s = await requireSession("ops");
  const id = String(formData.get("taskId"));
  await db.reviewTask.updateMany({ where: { id, claimedBy: s.id, status: "OPEN" }, data: { claimedBy: null, claimedAt: null } });
  redirect("/ops");
}

export async function decideCredential(formData: FormData) {
  const s = await requireSession("ops");
  const id = String(formData.get("taskId"));
  const t = await openTaskFor(id, s.id);
  const c = await db.credential.findUnique({ where: { id: t.subjectId } });
  if (!c || c.status !== "PENDING") {
    await close(id, s.id, "stale", "Credential changed before review");
    redirect("/ops?gone=1");
  }
  const action = String(formData.get("action"));
  const exp = String(formData.get("expiresAt") ?? "");
  const d: CredentialDecision =
    action === "verify"
      ? {
          action, number: normaliseNumber(String(formData.get("number") ?? "")), checkedRegister: formData.get("checked") === "on",
          expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(exp) ? parseSydneyLocal(`${exp}T23:59`) : null, conditions: String(formData.get("conditions") ?? "").trim(),
        }
      : { action: action === "reject" ? "reject" : "more-info", reason: String(formData.get("reason") ?? "") };
  const errors = credentialDecisionErrors(d, CHECK_RULES[c!.type].needsExpiry, new Date());
  if (errors.length) back(id, { error: errors.join(" ") });
  const label = CREDENTIAL_LABELS[c!.type];
  if (d.action === "verify") {
    await db.credential.update({
      where: { id: c!.id },
      data: { status: "VERIFIED", number: d.number, expiresAt: d.expiresAt, verifiedBy: `Ops: ${s.id}`, conditions: d.conditions || null, reviewNote: null, issuedAt: c!.issuedAt ?? new Date() },
    });
    await notify(c!.workerId, `${label} confirmed`, "It's in your wallet and counts for shifts now.");
  } else {
    await db.credential.update({ where: { id: c!.id }, data: { status: "REJECTED", reviewNote: d.reason.trim() } });
    await notify(c!.workerId, d.action === "reject" ? `We couldn't confirm your ${label}` : `We need a bit more on your ${label}`, d.reason.trim());
  }
  await close(id, s.id, d.action === "verify" ? "verified" : d.action, d.action === "verify" ? d.conditions || null : d.reason.trim());
  await audit(`ops:${s.id}`, `credential.${d.action}`, `credential:${c!.id}`, { type: c!.type, workerId: c!.workerId });
  redirect(`/ops?done=${encodeURIComponent(label)}`);
}

export async function decideInterview(formData: FormData) {
  const s = await requireSession("ops");
  const id = String(formData.get("taskId"));
  const t = await openTaskFor(id, s.id);
  const band = String(formData.get("band") ?? "") as ReviewBand | "";
  const note = String(formData.get("note") ?? "");
  const errors = interviewDecisionErrors({ band, note });
  if (errors.length) back(id, { error: errors.join(" ") });
  const it = await db.interview.update({
    where: { id: t.subjectId },
    data: { band, status: "COMPLETED", reviewedBy: `Ops: ${s.id}`, reviewedAt: new Date(), reviewNote: note.trim() },
  });
  await close(id, s.id, `band:${band}`, note.trim());
  await audit(`ops:${s.id}`, "interview.reviewed", `interview:${it.id}`, { band, workerId: it.workerId });
  redirect(`/ops?done=${encodeURIComponent(`Interview: ${BAND_LABELS[band as ReviewBand]}`)}`);
}

export async function decideVideo(formData: FormData) {
  const s = await requireSession("ops");
  const id = String(formData.get("taskId"));
  const t = await openTaskFor(id, s.id);
  const action = String(formData.get("action"));
  const note = String(formData.get("note") ?? "").trim();
  if (note.length < 15) back(id, { error: "Add a short note (15 characters or more)." });
  if (action === "approve") {
    await db.videoIntro.update({ where: { id: t.subjectId }, data: { status: "SCORED", reviewedBy: `Ops: ${s.id}`, reviewNote: note } });
  } else {
    await close(id, s.id, "redo", note);
    await deleteVideoRecord(t.subjectId);
    await db.worker.update({ where: { id: t.workerId }, data: { videoIntroDone: false } });
    await notify(t.workerId, "Please record your video intro again", note, "/worker/video");
  }
  await db.reviewTask.updateMany({ where: { id, status: "OPEN" }, data: { status: "DONE", outcome: "approved", note, closedBy: s.id, closedAt: new Date() } });
  await audit(`ops:${s.id}`, `video.${action === "approve" ? "approved" : "redo"}`, `video:${t.subjectId}`);
  redirect(`/ops?done=${encodeURIComponent("Video intro")}`);
}
