import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { REFERENCE_LINK_DAYS } from "./references";

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Records a request. No link exists until RTO staff issue one with issueReferenceLink. */
export async function createReferenceRequest(input: {
  workerId: string;
  facilityId: string | null;
  facilityName: string;
  supervisorName: string;
  supervisorEmail: string;
  placementHours: number;
  requestedBy: string;
}) {
  return db.placementReference.create({ data: { ...input, shareConsentAt: new Date() } });
}

/**
 * Issues (or reissues) the supervisor's one-time link and returns the token. Only its hash is
 * stored, so a reissue invalidates the old link. Milestone 5 emails it to the supervisor; until
 * then RTO staff copy it into an email. Never call this from a worker-facing action.
 */
export async function issueReferenceLink(referenceId: string): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  const now = new Date();
  await db.placementReference.update({
    where: { id: referenceId, status: "REQUESTED" },
    data: { tokenHash: hashToken(token), linkIssuedAt: now, expiresAt: new Date(now.getTime() + REFERENCE_LINK_DAYS * 86_400_000) },
  });
  return token;
}

export async function findByToken(token: string) {
  if (!/^[\w-]{8,64}$/.test(token)) return null;
  return db.placementReference.findUnique({ where: { tokenHash: hashToken(token) }, include: { worker: { select: { name: true } } } });
}

export function referenceUrl(token: string) {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  return `${base}/reference/${token}`;
}
