"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { SKILL_LABELS } from "@/lib/matching";
import { CREDENTIAL_LABELS } from "@/lib/compliance";
import { loadUpskillSettings } from "@/lib/upskill-store";
import { settingsErrors, type Settings } from "@/lib/upskill";

const back = (params: Record<string, string>) => redirect(`/rto/courses?${new URLSearchParams(params)}`);

export async function saveUpskillSettings(formData: FormData) {
  const s = await requireSession("rto");
  const n = (k: string) => Number(formData.get(k));
  const next: Settings = { windowDays: n("windowDays"), tier1Shifts: n("tier1Shifts"), tier2Shifts: n("tier2Shifts"), tier3Shifts: n("tier3Shifts"), tier3DiscountPct: n("tier3DiscountPct") };
  const errors = settingsErrors(next);
  if (errors.length) back({ error: errors.join(" ") });
  const before = await loadUpskillSettings();
  await db.upskillSettings.upsert({ where: { id: "default" }, create: { id: "default", ...next, updatedBy: s.id }, update: { ...next, updatedBy: s.id } });
  const pick = ({ windowDays, tier1Shifts, tier2Shifts, tier3Shifts, tier3DiscountPct }: Settings) => ({ windowDays, tier1Shifts, tier2Shifts, tier3Shifts, tier3DiscountPct });
  await audit(`rto:${s.id}`, "upskill.settings_changed", "upskill:settings", { before: pick(before), after: pick(next) });
  back({ saved: "1" });
}

export async function toggleCourse(formData: FormData) {
  const s = await requireSession("rto");
  const id = String(formData.get("courseId"));
  const c = await db.course.findUnique({ where: { id } });
  if (!c) back({});
  await db.course.update({ where: { id }, data: { active: !c!.active } });
  await audit(`rto:${s.id}`, c!.active ? "course.hidden" : "course.shown", `course:${id}`);
  back({});
}

export async function addCourse(formData: FormData) {
  const s = await requireSession("rto");
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const kind = get("kind");
  const title = get("title");
  const price = Number(get("price"));
  const skill = get("skill") || null;
  const credentialType = get("credentialType") || null;
  const unitCode = get("unitCode").toUpperCase() || null;
  if (!["REFRESHER", "CPD", "ACCREDITED"].includes(kind)) back({ error: "Choose a course type." });
  if (title.length < 3) back({ error: "Give the course a title." });
  if (!(price >= 0 && price <= 20000)) back({ error: "Enter a full price between $0 and $20,000." });
  if (skill && !SKILL_LABELS[skill]) back({ error: "Unknown skill." });
  if (credentialType && !(credentialType in CREDENTIAL_LABELS)) back({ error: "Unknown credential." });
  if (kind === "ACCREDITED" && !unitCode) back({ error: "Accredited courses need a unit code." });
  const c = await db.course.create({
    data: {
      title, kind: kind as "REFRESHER" | "CPD" | "ACCREDITED", priceCents: Math.round(price * 100), skill, unitCode,
      credentialType: credentialType as keyof typeof CREDENTIAL_LABELS | null,
      durationLabel: get("duration") || "See details", description: get("description") || title,
    },
  });
  await audit(`rto:${s.id}`, "course.added", `course:${c.id}`, { title, kind, priceCents: c.priceCents });
  back({ added: "1" });
}

/** Paid requests: the campus confirms payment outside the app, then marks the place enrolled or declines it. */
export async function decideRequest(formData: FormData) {
  const s = await requireSession("rto");
  const id = String(formData.get("enrolmentId"));
  const ok = formData.get("outcome") === "ENROLLED";
  const e = await db.courseEnrolment.findUnique({ where: { id }, include: { course: true } });
  if (!e || e.status !== "REQUESTED") back({});
  await db.courseEnrolment.update({ where: { id }, data: { status: ok ? "ENROLLED" : "CANCELLED" } });
  await db.notification.create({
    data: {
      workerId: e!.workerId, kind: "course", link: "/worker/courses",
      title: ok ? `You're enrolled: ${e!.course.title}` : `Place not confirmed: ${e!.course.title}`,
      body: ok ? "Your place is confirmed. The campus will send your start details." : "The campus couldn't confirm this place. Call the campus if you'd like to talk about it.",
    },
  });
  await audit(`rto:${s.id}`, ok ? "course.request_enrolled" : "course.request_declined", `course:${e!.courseId}`, { workerId: e!.workerId });
  back({ decided: "1" });
}
