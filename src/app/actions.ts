"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit, loadWorker, toMatchShift, toMatchWorker } from "@/lib/data";
import { checkEligibility } from "@/lib/compliance";
import { CULTURE_TAGS, LANGUAGES, scoreWorker } from "@/lib/matching";
import { clearSession, requireApprovedFacility, requireSession, setSession } from "@/lib/session";
import { getStaff } from "@/lib/staff";
import { endMemberSession, getMember } from "@/lib/member";
import { parseSydneyLocal } from "@/lib/time";
import { sendShiftAlerts, urgentBroadcast } from "@/lib/shift-alerts-store";
import { DEFAULT_URGENT_RADIUS_KM, URGENT_RADIUS_OPTIONS } from "@/lib/shift-alerts";
import type { Role } from "@prisma/client";

/** Staff only: open the worker app, a facility portal, the RTO console or ops as that person sees it. */
export async function signIn(formData: FormData) {
  if (!(await getStaff())) redirect("/login");
  const kind = String(formData.get("kind"));
  if (kind !== "worker" && kind !== "facility" && kind !== "rto" && kind !== "ops") redirect("/");
  const id = String(formData.get("id") ?? "rto").slice(0, 60);
  await setSession({ kind, id });
  redirect(`/${kind}`);
}

/** Leaves a view. A student or facility team member who signed in themselves is signed out. */
export async function signOut() {
  const m = await getMember();
  await clearSession();
  if (m) {
    await endMemberSession();
    redirect(m.kind === "facility" ? "/facility/login" : "/join");
  }
  redirect("/");
}

/** Re-check compliance at the moment of booking: a credential may have lapsed since the shortlist. */
async function assertEligible(workerId: string, shiftId: string) {
  const [worker, shift] = await Promise.all([loadWorker(workerId), db.shift.findUnique({ where: { id: shiftId }, include: { facility: true } })]);
  if (!worker || !shift) throw new Error("Not found");
  const blockers = checkEligibility(toMatchWorker(worker, shift.facilityId), toMatchShift(shift));
  return { worker, shift, blockers };
}

// ---- Facility ----

export async function postShift(formData: FormData) {
  const { facility } = await requireApprovedFacility();
  const date = String(formData.get("date"));
  const start = parseSydneyLocal(`${date}T${formData.get("start")}`);
  let end = parseSydneyLocal(`${date}T${formData.get("end")}`);
  if (end <= start) end = new Date(end.getTime() + 86_400_000); // overnight shift
  const shift = await db.shift.create({
    data: {
      facilityId: facility.id,
      setting: facility.setting,
      role: String(formData.get("role")) as Role,
      startsAt: start,
      endsAt: end,
      skills: formData.getAll("skills").map(String),
      involvesChildren: formData.get("children") === "on",
      language: String(formData.get("language") || "") || null,
      hourlyRate: Number(formData.get("rate") || 38.5),
      notes: String(formData.get("notes") || "") || null,
    },
  });
  await audit(`facility:${facility.id}`, "shift.posted", `shift:${shift.id}`);
  // Tell cleared workers nearby. Urgent shifts go to everyone in the chosen range straight away and
  // the first to accept is booked; ordinary ones respect each worker's daily alert limit.
  if (formData.get("urgent") === "on") {
    const r = Number(formData.get("radius"));
    const radiusKm = (URGENT_RADIUS_OPTIONS as readonly number[]).includes(r) ? r : DEFAULT_URGENT_RADIUS_KM;
    const n = await urgentBroadcast(shift.id, radiusKm, `facility:${facility.id}`);
    redirect(`/facility/shifts/${shift.id}?urgent=${n}`);
  }
  const run = await sendShiftAlerts(shift.id, { actor: `facility:${facility.id}` });
  redirect(`/facility/shifts/${shift.id}?alerted=${run.alerted}`);
}

export async function offerShift(formData: FormData) {
  const { s } = await requireApprovedFacility();
  const shiftId = String(formData.get("shiftId"));
  const workerId = String(formData.get("workerId"));
  const { worker, shift, blockers } = await assertEligible(workerId, shiftId);
  if (shift.facilityId !== s.id) throw new Error("Not your shift");
  if (blockers.length) {
    await audit(`facility:${s.id}`, "booking.blocked", `shift:${shiftId}`, { workerId, blockers: blockers.map((b) => b.message) });
    redirect(`/facility/shifts/${shiftId}?blocked=1`);
  }
  if (shift.status !== "OPEN") redirect(`/facility/shifts/${shiftId}`);
  const m = scoreWorker(toMatchWorker(worker, shift.facilityId), toMatchShift(shift), new Date());
  await db.$transaction([
    db.booking.create({ data: { shiftId, workerId, status: "OFFERED", matchScore: m.score, reasons: m.reasons } }),
    db.shift.update({ where: { id: shiftId }, data: { status: "OFFERED" } }),
  ]);
  await audit(`facility:${s.id}`, "booking.offered", `shift:${shiftId}`, { workerId, score: m.score });
  revalidatePath(`/facility/shifts/${shiftId}`);
}

export async function withdrawOffer(formData: FormData) {
  const s = await requireSession("facility");
  const bookingId = String(formData.get("bookingId"));
  const b = await db.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { shift: true } });
  if (b.shift.facilityId !== s.id) throw new Error("Not your shift");
  await db.$transaction([
    db.booking.update({ where: { id: bookingId }, data: { status: "CANCELLED" } }),
    db.shift.update({ where: { id: b.shiftId }, data: { status: "OPEN" } }),
  ]);
  revalidatePath(`/facility/shifts/${b.shiftId}`);
}

export async function toggleFavourite(formData: FormData) {
  const s = await requireSession("facility");
  const workerId = String(formData.get("workerId"));
  const key = { facilityId_workerId: { facilityId: s.id, workerId } };
  const existing = await db.favourite.findUnique({ where: key });
  if (existing) await db.favourite.delete({ where: key });
  else await db.favourite.create({ data: { facilityId: s.id, workerId } });
  revalidatePath("/facility", "layout");
}

// ---- Worker ----

/** Worker taps "Accept" on an offer or books an open shift from their feed. */
export async function acceptShift(formData: FormData) {
  const s = await requireSession("worker");
  const shiftId = String(formData.get("shiftId"));
  const { worker, shift, blockers } = await assertEligible(s.id, shiftId);
  if (blockers.length) {
    await audit(`worker:${s.id}`, "booking.blocked", `shift:${shiftId}`, { blockers: blockers.map((b) => b.message) });
    redirect(`/worker?tab=shifts&blocked=${encodeURIComponent(blockers[0].message)}`);
  }
  const offer = await db.booking.findFirst({ where: { shiftId, workerId: s.id, status: "OFFERED" } });
  const m = scoreWorker(toMatchWorker(worker, shift.facilityId, new Date()), toMatchShift(shift), new Date());
  // First to accept wins: the shift only moves to BOOKED if it is still in the state this worker saw,
  // so two workers tapping Accept on an urgent shift at the same moment can't both be booked.
  const booked = await db.$transaction(async (tx) => {
    const claim = await tx.shift.updateMany({ where: { id: shiftId, status: offer ? "OFFERED" : "OPEN" }, data: { status: "BOOKED" } });
    if (claim.count !== 1) return false;
    if (offer) await tx.booking.update({ where: { id: offer.id }, data: { status: "ACCEPTED", respondedAt: new Date() } });
    else await tx.booking.create({ data: { shiftId, workerId: s.id, status: "ACCEPTED", matchScore: m.score, reasons: m.reasons, respondedAt: new Date() } });
    return true;
  });
  if (!booked) redirect("/worker?tab=shifts&taken=1");
  await audit(`worker:${s.id}`, "booking.accepted", `shift:${shiftId}`);
  redirect("/worker?booked=1");
}

export async function declineShift(formData: FormData) {
  const s = await requireSession("worker");
  const shiftId = String(formData.get("shiftId"));
  const offer = await db.booking.findFirst({ where: { shiftId, workerId: s.id, status: "OFFERED" } });
  if (offer) {
    await db.$transaction([
      db.booking.update({ where: { id: offer.id }, data: { status: "DECLINED", respondedAt: new Date() } }),
      db.shift.update({ where: { id: shiftId }, data: { status: "OPEN" } }),
    ]);
  } else {
    // A pass on an open shift is recorded so the feed stops showing it.
    await db.booking.create({ data: { shiftId, workerId: s.id, status: "DECLINED", matchScore: 0, reasons: [], respondedAt: new Date() } });
  }
  revalidatePath("/worker");
}

export async function saveFacilityProfile(formData: FormData) {
  const s = await requireSession("facility");
  const residentLanguages = formData.getAll("languages").map(String).filter((l) => LANGUAGES.includes(l));
  const culturalNeeds = formData.getAll("culture").map(String).filter((t) => t in CULTURE_TAGS);
  await db.facility.update({ where: { id: s.id }, data: { residentLanguages, culturalNeeds } });
  await audit(`facility:${s.id}`, "facility.profile_updated", `facility:${s.id}`, { residentLanguages, culturalNeeds });
  redirect("/facility/profile?saved=1");
}
