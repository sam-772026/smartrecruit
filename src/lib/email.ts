import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Optional email delivery over plain SMTP (for example the mailbox that comes with Hostinger email
 * hosting). Turned on by setting SMTP_URL and MAIL_FROM; without them, nothing is emailed and alerts
 * stay in the app only.
 *
 *   SMTP_URL=smtps://alerts%40example.edu.au:password@smtp.hostinger.com:465
 *   MAIL_FROM="CareMatch <alerts@example.edu.au>"
 */
let transport: Transporter | null | undefined;

export function emailEnabled(): boolean {
  return Boolean(process.env.SMTP_URL && process.env.MAIL_FROM);
}

function getTransport(): Transporter | null {
  if (transport !== undefined) return transport;
  transport = emailEnabled() ? nodemailer.createTransport(process.env.SMTP_URL!) : null;
  return transport;
}

export interface Email {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends each email, one at a time so a small mailbox's rate limit isn't hit. Never throws: a failed
 * email is logged and the in-app alert still stands. Returns how many were accepted by the server.
 */
export async function sendEmails(emails: Email[]): Promise<number> {
  const t = getTransport();
  if (!t) return 0;
  let sent = 0;
  for (const e of emails) {
    try {
      await t.sendMail({ from: process.env.MAIL_FROM, to: e.to, subject: e.subject, text: e.text });
      sent++;
    } catch (err) {
      console.error("email failed", e.subject, err instanceof Error ? err.message : err);
    }
  }
  return sent;
}
