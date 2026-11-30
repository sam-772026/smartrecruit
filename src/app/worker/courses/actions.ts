"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { workerUpskill } from "@/lib/upskill-store";
import { dollars } from "@/lib/upskill";

/** Free places are taken straight away. Paid places go to the RTO as a request; nothing is charged in the app. */
export async function enrolCourse(formData: FormData) {
  const s = await requireSession("worker");
  const courseId = String(formData.get("courseId"));
  const now = new Date();
  const up = await workerUpskill(s.id, now);
  const course = up.courses.find((c) => c.id === courseId);
  if (!course) redirect("/worker/courses?error=" + encodeURIComponent("That course isn't available any more."));
  if (up.enrolments.some((e) => e.courseId === courseId)) redirect("/worker/courses");
  const price = up.price(course);
  const status = price.cents === 0 ? "ENROLLED" : "REQUESTED";
  await db.courseEnrolment.create({ data: { courseId, workerId: s.id, status, priceCents: price.cents, tier: up.tier } });
  await db.notification.create({
    data: {
      workerId: s.id, kind: "course", link: "/worker/courses",
      title: status === "ENROLLED" ? `You're enrolled: ${course.title}` : `Place requested: ${course.title}`,
      body: status === "ENROLLED"
        ? "It's free for you because you're working with us. We'll send the details for your first session."
        : `The campus will contact you about payment (${dollars(price.cents)}) and start dates.`,
    },
  });
  await audit(`worker:${s.id}`, status === "ENROLLED" ? "course.enrolled" : "course.requested", `course:${courseId}`, { priceCents: price.cents, tier: up.tier, shifts: up.shifts });
  redirect(`/worker/courses?${status === "ENROLLED" ? "enrolled" : "requested"}=1`);
}

export async function cancelEnrolment(formData: FormData) {
  const s = await requireSession("worker");
  const id = String(formData.get("enrolmentId"));
  const e = await db.courseEnrolment.findUnique({ where: { id } });
  if (!e || e.workerId !== s.id || e.status === "COMPLETED") redirect("/worker/courses");
  await db.courseEnrolment.update({ where: { id }, data: { status: "CANCELLED" } });
  await audit(`worker:${s.id}`, "course.cancelled", `course:${e.courseId}`);
  redirect("/worker/courses?cancelled=1");
}
