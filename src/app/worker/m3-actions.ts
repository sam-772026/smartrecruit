"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { refresherBlocker } from "@/lib/alerts";
import { CULTURE_TAGS, LANGUAGES } from "@/lib/matching";
import { createReferenceRequest } from "@/lib/reference-store";

export async function bookRefresherSession(formData: FormData) {
  const s = await requireSession("worker");
  const sessionId = String(formData.get("sessionId"));
  const now = new Date();
  const session = await db.refresherSession.findUnique({ where: { id: sessionId } });
  if (!session) redirect("/worker?tab=wallet");
  const [bookings, sessions] = await Promise.all([
    db.refresherBooking.findMany({ where: { OR: [{ sessionId }, { workerId: s.id }] } }),
    db.refresherSession.findMany({ where: { credentialType: session.credentialType } }),
  ]);
  const blocker = refresherBlocker(session, s.id, bookings, sessions, now);
  if (blocker) redirect(`/worker/refresher?type=${session.credentialType}&error=${encodeURIComponent(blocker)}`);
  await db.refresherBooking.upsert({
    where: { sessionId_workerId: { sessionId, workerId: s.id } },
    create: { sessionId, workerId: s.id },
    update: { status: "BOOKED", createdAt: now },
  });
  await db.notification.create({
    data: {
      workerId: s.id, kind: "refresher", title: "Refresher booked",
      body: `You're booked in for ${session.location}. Bring photo ID. We'll update your wallet when you finish.`, link: `/worker/refresher?type=${session.credentialType}`,
    },
  });
  await audit(`worker:${s.id}`, "refresher.booked", `session:${sessionId}`);
  redirect(`/worker/refresher?type=${session.credentialType}&booked=1`);
}

export async function cancelRefresherBooking(formData: FormData) {
  const s = await requireSession("worker");
  const id = String(formData.get("bookingId"));
  const b = await db.refresherBooking.findUnique({ where: { id }, include: { session: true } });
  if (!b || b.workerId !== s.id || b.status !== "BOOKED") redirect("/worker?tab=wallet");
  await db.refresherBooking.update({ where: { id }, data: { status: "CANCELLED" } });
  await audit(`worker:${s.id}`, "refresher.cancelled", `session:${b.sessionId}`);
  redirect(`/worker/refresher?type=${b.session.credentialType}`);
}

export async function saveProfile(formData: FormData) {
  const s = await requireSession("worker");
  const languages = formData.getAll("languages").map(String).filter((l) => LANGUAGES.includes(l));
  const culturalKnowledge = formData.getAll("culture").map(String).filter((t) => t in CULTURE_TAGS);
  await db.worker.update({ where: { id: s.id }, data: { languages: ["English", ...languages], culturalKnowledge } });
  await audit(`worker:${s.id}`, "profile.updated", `worker:${s.id}`, { languages, culturalKnowledge });
  redirect("/worker/profile?saved=1");
}

const RefRequest = z.object({
  facilityId: z.string(),
  facilityName: z.string().trim().max(120),
  supervisorName: z.string().trim().min(3, "Enter your supervisor's name").max(80),
  supervisorEmail: z.email("Enter a valid email"),
  placementHours: z.coerce.number().int().min(1).max(1000),
  consent: z.literal("on", { message: "Tick the box to agree to share the reference" }),
});

export async function requestReference(formData: FormData) {
  const s = await requireSession("worker");
  const parsed = RefRequest.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/worker/reference?error=${encodeURIComponent(parsed.error.issues[0].message)}`);
  const d = parsed.data;
  const facility = d.facilityId ? await db.facility.findUnique({ where: { id: d.facilityId } }) : null;
  const name = facility?.name ?? d.facilityName;
  if (!name) redirect(`/worker/reference?error=${encodeURIComponent("Enter where you did your placement")}`);
  await createReferenceRequest({
    workerId: s.id, facilityId: facility?.id ?? null, facilityName: name, supervisorName: d.supervisorName,
    supervisorEmail: d.supervisorEmail, placementHours: d.placementHours, requestedBy: `worker:${s.id}`,
  });
  await audit(`worker:${s.id}`, "reference.requested", `worker:${s.id}`, { facility: name });
  redirect("/worker/reference?sent=1");
}

export async function markAlertsRead() {
  const s = await requireSession("worker");
  await db.notification.updateMany({ where: { workerId: s.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/worker");
  redirect("/worker/alerts");
}
