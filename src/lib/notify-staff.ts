import "server-only";
import { db } from "./db";
import { emailEnabled, sendEmails } from "./email";
import { appUrl } from "./facility-accounts";

/**
 * Tells the RTO's admins about something waiting for them (a facility to approve, a student to
 * check). By email when the server can send it; the waiting item always shows in the RTO console too.
 */
export async function notifyAdmins(subject: string, text: string, path: string) {
  if (!emailEnabled()) return;
  const admins = await db.staffUser.findMany({ where: { isAdmin: true, active: true }, select: { email: true } });
  await sendEmails(admins.map((a) => ({ to: a.email, subject, text: `${text}\n\n${appUrl()}${path}\n` })));
}
