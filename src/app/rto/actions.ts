"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { activeBadges, checkBadge, unitForSkill } from "@/lib/badges";
import { SKILL_LABELS } from "@/lib/matching";
import { renewedExpiry } from "@/lib/alerts";
import { runExpiryAlerts } from "@/lib/alerts-job";
import { CREDENTIAL_LABELS } from "@/lib/compliance";
import { parseSydneyLocal } from "@/lib/time";
import { createReferenceRequest, issueReferenceLink } from "@/lib/reference-store";

const back = (path: string, params: Record<string, string>) => redirect(`${path}?${new URLSearchParams(params)}`);

export async function awardBadge(formData: FormData) {
  const s = await requireSession("rto");
  const workerId = String(formData.get("workerId"));
  const req = {
    skill: String(formData.get("skill") ?? ""),
    trainerName: String(formData.get("trainerName") ?? ""),
    evidence: String(formData.get("evidence") ?? ""),
    observed: formData.get("observed") === "on",
  };
  const w = await db.worker.findUnique({ where: { id: workerId }, include: { badges: true } });
  if (!w) back("/rto/badges", { error: "Choose a student." });
  const { errors } = checkBadge({ unitsCompleted: w!.unitsCompleted, badges: activeBadges(w!.badges) }, req);
  if (errors.length) back("/rto/badges", { error: errors.join(" "), workerId });
  const badge = await db.badge.create({
    data: {
      workerId, skill: req.skill, label: SKILL_LABELS[req.skill], trainerName: req.trainerName.trim(), evidence: req.evidence.trim(),
      unitCode: unitForSkill(req.skill), verifiedAt: new Date(),
    },
  });
  await db.notification.create({
    data: { workerId, kind: "badge", title: `New badge: ${badge.label}`, body: `${badge.trainerName} signed off your ${badge.label.toLowerCase()} skills. Facilities will see it on your profile.`, link: "/worker?tab=wallet" },
  });
  await audit(`rto:${s.id}`, "badge.awarded", `worker:${workerId}`, { skill: req.skill, trainer: badge.trainerName });
  back("/rto/badges", { awarded: `${badge.label} for ${w!.name}` });
}

export async function revokeBadge(formData: FormData) {
  const s = await requireSession("rto");
  const id = String(formData.get("badgeId"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 5) back("/rto/badges", { error: "Give a reason for withdrawing the badge." });
  const b = await db.badge.update({ where: { id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason } });
  await audit(`rto:${s.id}`, "badge.revoked", `worker:${b.workerId}`, { skill: b.skill, reason });
  back("/rto/badges", { revoked: b.label });
}

const RtoRefRequest = z.object({
  workerId: z.string().min(1, "Choose a student"),
  facilityId: z.string(),
  facilityName: z.string().trim().max(120),
  supervisorName: z.string().trim().min(3, "Enter the supervisor's name").max(80),
  supervisorEmail: z.email("Enter a valid email"),
  placementHours: z.coerce.number().int().min(1).max(1000),
});

/** RTO staff request a reference for a student. Consent comes from the enrolment agreement. */
export async function rtoRequestReference(formData: FormData) {
  const s = await requireSession("rto");
  const p = RtoRefRequest.safeParse(Object.fromEntries(formData));
  if (!p.success) back("/rto/references", { error: p.error.issues[0].message });
  const d = p.data!;
  const facility = d.facilityId ? await db.facility.findUnique({ where: { id: d.facilityId } }) : null;
  const name = facility?.name ?? d.facilityName;
  if (!name) back("/rto/references", { error: "Enter where the placement was." });
  const ref = await createReferenceRequest({
    workerId: d.workerId, facilityId: facility?.id ?? null, facilityName: name, supervisorName: d.supervisorName,
    supervisorEmail: d.supervisorEmail, placementHours: d.placementHours, requestedBy: `rto:${s.id}`,
  });
  const token = await issueReferenceLink(ref.id);
  await audit(`rto:${s.id}`, "reference.link_issued", `worker:${d.workerId}`, { referenceId: ref.id });
  back("/rto/references", { token, for: ref.id });
}

export async function rtoIssueLink(formData: FormData) {
  const s = await requireSession("rto");
  const id = String(formData.get("referenceId"));
  const ref = await db.placementReference.findUnique({ where: { id } });
  if (!ref || ref.status !== "REQUESTED") back("/rto/references", { error: "That request is no longer open." });
  const token = await issueReferenceLink(id);
  await audit(`rto:${s.id}`, "reference.link_issued", `worker:${ref!.workerId}`, { referenceId: id });
  back("/rto/references", { token, for: id });
}

export async function addRefresherSession(formData: FormData) {
  const s = await requireSession("rto");
  const type = String(formData.get("type"));
  const date = String(formData.get("date"));
  const start = String(formData.get("start"));
  const hours = Number(formData.get("hours"));
  const capacity = Number(formData.get("capacity"));
  const location = String(formData.get("location") ?? "").trim();

  if (!["CPR", "FIRST_AID"].includes(type) || !date || !start || !(hours > 0 && hours <= 10) || !(capacity > 0 && capacity <= 60) || location.length < 3) {
    back("/rto/refreshers", { error: "Fill in every field." });
  }
  const startsAt = parseSydneyLocal(`${date}T${start}`);
  if (startsAt <= new Date()) back("/rto/refreshers", { error: "Pick a time in the future." });
  await db.refresherSession.create({
    data: { credentialType: type as "CPR" | "FIRST_AID", startsAt, endsAt: new Date(startsAt.getTime() + hours * 3_600_000), capacity, location },
  });
  await audit(`rto:${s.id}`, "refresher.session_added", `type:${type}`);
  back("/rto/refreshers", { added: "1" });
}

/** Marks attendance. "Attended" renews the credential in the worker's wallet as an RTO record. */
export async function markAttendance(formData: FormData) {
  const s = await requireSession("rto");
  const id = String(formData.get("bookingId"));
  const attended = formData.get("outcome") === "ATTENDED";
  const b = await db.refresherBooking.findUnique({ where: { id }, include: { session: true } });
  if (!b || b.status !== "BOOKED") back("/rto/refreshers", { error: "That booking has already been marked." });
  if (b!.session.startsAt > new Date()) back("/rto/refreshers", { error: "You can mark attendance once the session has started." });
  await db.refresherBooking.update({ where: { id }, data: { status: attended ? "ATTENDED" : "NO_SHOW" } });
  if (attended) {
    const type = b!.session.credentialType;
    const expiresAt = renewedExpiry(type, b!.session.endsAt);
    await db.credential.create({
      data: { workerId: b!.workerId, type, status: "VERIFIED", issuedAt: b!.session.endsAt, expiresAt, verifiedBy: "RTO record", number: `RTO-${id.slice(-6).toUpperCase()}` },
    });
    await db.notification.create({
      data: { workerId: b!.workerId, kind: "refresher", title: `${CREDENTIAL_LABELS[type]} renewed`, body: `Your wallet now shows it valid until ${expiresAt!.toLocaleDateString("en-AU")}.`, link: "/worker?tab=wallet" },
    });
  }
  await audit(`rto:${s.id}`, attended ? "refresher.attended" : "refresher.no_show", `worker:${b!.workerId}`, { sessionId: b!.sessionId });
  back("/rto/refreshers", { marked: "1" });
}

export async function runAlertsNow() {
  const s = await requireSession("rto");
  const n = await runExpiryAlerts(db);
  await audit(`rto:${s.id}`, "alerts.run", "expiry", { sent: n });
  back("/rto/refreshers", { sent: String(n) });
}
