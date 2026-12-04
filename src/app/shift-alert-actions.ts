"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { requireApprovedFacility, requireSession } from "@/lib/session";
import { urgentBroadcast } from "@/lib/shift-alerts-store";
import { ALERT_RADIUS_OPTIONS, DEFAULT_URGENT_RADIUS_KM, URGENT_RADIUS_OPTIONS } from "@/lib/shift-alerts";

function pick<T extends readonly number[]>(v: FormDataEntryValue | null, options: T, fallback: number): T[number] {
  const n = Number(v);
  return (options as readonly number[]).includes(n) ? (n as T[number]) : (fallback as T[number]);
}

/** Facility: broadcast an open shift to cleared workers nearby. The first to accept is booked. */
export async function broadcastUrgent(formData: FormData) {
  const { s } = await requireApprovedFacility();
  const shiftId = String(formData.get("shiftId"));
  const radiusKm = pick(formData.get("radius"), URGENT_RADIUS_OPTIONS, DEFAULT_URGENT_RADIUS_KM);
  const shift = await db.shift.findUnique({ where: { id: shiftId } });
  if (!shift || shift.facilityId !== s.id) throw new Error("Not your shift");
  if (shift.status !== "OPEN" || shift.startsAt <= new Date()) redirect(`/facility/shifts/${shiftId}`);
  const run = await urgentBroadcast(shiftId, radiusKm, `facility:${s.id}`);
  redirect(`/facility/shifts/${shiftId}?urgent=${run}`);
}

/** Worker: shift alert settings. */
export async function saveAlertSettings(formData: FormData) {
  const s = await requireSession("worker");
  const data = {
    shiftAlerts: formData.get("shiftAlerts") === "on",
    alertRadiusKm: pick(formData.get("radius"), ALERT_RADIUS_OPTIONS, 15),
    alertEmail: formData.get("alertEmail") === "on",
  };
  await db.worker.update({ where: { id: s.id }, data });
  await audit(`worker:${s.id}`, "worker.alert_settings", `worker:${s.id}`, data);
  redirect("/worker/alerts?saved=1");
}
