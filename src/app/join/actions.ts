"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { clearProof, demo, readProof, sendCode, verifyCode } from "@/lib/codes";
import { startMemberSession } from "@/lib/member";
import { notifyAdmins } from "@/lib/notify-staff";
import { privacyFacts } from "@/lib/privacy";
import { WORKER_CONSENT_STATEMENT, noticeVersion } from "@/content/privacy";
import { normaliseEmail, validEmail } from "@/lib/staff-auth";
import { cleanStudentId, matchStudent, normaliseMobile, parseBirthDate, withMessage } from "@/lib/member-auth";

/**
 * Students and graduates sign in, or sign up, with their email and a one-time code. No passwords.
 * A new sign-up is matched to the student's record (imported from VETtrak) by student ID and date of
 * birth; anyone who doesn't match goes to a list for RTO staff to approve.
 */

export async function joinSendCode(fd: FormData) {
  const email = normaliseEmail(String(fd.get("email") ?? ""));
  if (!validEmail(email)) redirect(withMessage("/join", { error: "Enter your email address.", email }));
  const r = await sendCode("student", email, "sign in to CareMatch");
  if (!r.ok) redirect(withMessage("/join", { error: r.error, email }));
  redirect(withMessage("/join/code", { c: r.codeId, d: r.demoCode }));
}

export async function joinVerify(fd: FormData) {
  const codeId = String(fd.get("c") ?? "");
  const r = await verifyCode(codeId, "student", String(fd.get("code") ?? ""));
  if (!r.ok) redirect(r.restart ? withMessage("/join", { error: r.error }) : withMessage("/join/code", { c: codeId, error: r.error, d: demo(fd) }));
  await afterConfirmedEmail(r.email);
}

/** Where a person goes once their email is confirmed: straight in, the waiting page, or the sign-up form. */
async function afterConfirmedEmail(email: string) {
  const worker = await db.worker.findUnique({ where: { email }, select: { id: true, signedUpAt: true } });
  if (worker) {
    if (!worker.signedUpAt) await db.worker.update({ where: { id: worker.id }, data: { signedUpAt: new Date() } });
    await clearProof();
    await startMemberSession("worker", worker.id);
    await audit(`worker:${worker.id}`, "worker.signed-in", `worker:${worker.id}`);
    redirect("/worker"); // the privacy notice comes first if they haven't agreed yet
  }
  const waiting = await db.studentSignup.findFirst({ where: { email, status: { in: ["PENDING", "DECLINED"] } }, orderBy: { createdAt: "desc" } });
  if (waiting) {
    await clearProof();
    redirect(waiting.status === "PENDING" ? "/join/pending" : "/join/pending?declined=1");
  }
  redirect("/join/details");
}

export async function joinDetails(fd: FormData) {
  const proof = await readProof("student");
  if (!proof) redirect(withMessage("/join", { error: "That took a while, so please confirm your email again." }));
  const email = proof.email;
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const sidRaw = String(fd.get("studentId") ?? "");
  const dobRaw = String(fd.get("dob") ?? "");
  const mobileRaw = String(fd.get("mobile") ?? "");
  const back = (error: string) => redirect(withMessage("/join/details", { error, name, sid: sidRaw.slice(0, 30), dob: dobRaw.slice(0, 10), mobile: mobileRaw.slice(0, 20) }));

  if (name.length < 2) back("Enter your full name.");
  const studentId = cleanStudentId(sidRaw);
  if (!studentId) back("Enter your student ID as it appears on your student card or enrolment email.");
  const dob = parseBirthDate(dobRaw);
  if (!dob) back("Enter your date of birth.");
  const phone = normaliseMobile(mobileRaw);
  if (!phone) back("Enter an Australian mobile number, like 0412 345 678.");
  if (fd.get("consent") !== "on") back("Please tick the box to agree to the privacy notice.");

  // Someone may have finished in another tab.
  if (await db.worker.findUnique({ where: { email }, select: { id: true } })) await afterConfirmedEmail(email);

  const version = noticeVersion(privacyFacts());
  const at = new Date();
  const record = await db.worker.findUnique({ where: { studentId: studentId! }, select: { id: true, dateOfBirth: true, signedUpAt: true } });
  const mismatches = await db.auditEvent.count({ where: { action: "student.signup-mismatch", subject: `student-id:${studentId}`, at: { gt: new Date(Date.now() - 86_400_000) } } });
  const outcome = matchStudent(dob!, record, mismatches);

  if (outcome.kind === "link") {
    await db.worker.update({
      where: { id: outcome.workerId },
      data: { email, phone: phone!, signedUpAt: at, privacyConsentAt: at, privacyConsentVersion: version },
    });
    await audit(`worker:${outcome.workerId}`, "student.signed-up", `worker:${outcome.workerId}`, { matchedBy: "student ID and date of birth" });
    await audit(`worker:${outcome.workerId}`, "worker.privacy.consented", `worker:${outcome.workerId}`, { version, statement: WORKER_CONSENT_STATEMENT, at: at.toISOString() });
    await clearProof();
    await startMemberSession("worker", outcome.workerId);
    redirect("/worker?welcome=1");
  }

  if (record && record.dateOfBirth && !record.signedUpAt) {
    await audit("sign-up", "student.signup-mismatch", `student-id:${studentId}`, { email });
  }
  const signup = await db.studentSignup.create({
    data: { email, name, phone: phone!, studentId, dateOfBirth: dob, reason: outcome.reason, consentAt: at, consentVersion: version },
  });
  await audit("sign-up", "student.signup-pending", `signup:${signup.id}`, { studentId, reason: outcome.reason });
  await notifyAdmins(`Student sign-up to check: ${name}`, `${name} (${email}, student ID ${studentId}) signed up to CareMatch but couldn't be matched to a student record automatically.\n\nReason: ${outcome.reason}\n\nLink them to their record, add them, or decline under Sign-ups in the RTO console.`, "/rto/signups");
  await clearProof();
  redirect("/join/pending");
}
