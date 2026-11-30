/**
 * Ops review queue. Everything a person must look at lands here: checks to verify, interviews the
 * scorer flagged, video intros it couldn't assess. Each kind has a turnaround target.
 */
export type TaskKind = "CREDENTIAL" | "INTERVIEW" | "VIDEO";

export const SLA_HOURS: Record<TaskKind, number> = { CREDENTIAL: 24, INTERVIEW: 48, VIDEO: 48 };
export const KIND_LABELS: Record<TaskKind, string> = { CREDENTIAL: "Verify a check", INTERVIEW: "Review an interview", VIDEO: "Review a video intro" };

export function dueAt(kind: TaskKind, createdAt: Date): Date {
  return new Date(createdAt.getTime() + SLA_HOURS[kind] * 3_600_000);
}

export type SlaState = "overdue" | "due-soon" | "ok";

export function slaState(due: Date, now: Date): SlaState {
  const left = due.getTime() - now.getTime();
  if (left < 0) return "overdue";
  if (left < 4 * 3_600_000) return "due-soon";
  return "ok";
}

export interface TaskLike {
  id: string;
  kind: TaskKind;
  dueAt: Date;
  claimedBy: string | null;
}

/** Overdue first, then soonest due. Tasks claimed by someone else sink to the bottom. */
export function queueOrder<T extends TaskLike>(tasks: T[], me: string): T[] {
  return [...tasks].sort((a, b) => {
    const aOther = a.claimedBy && a.claimedBy !== me ? 1 : 0;
    const bOther = b.claimedBy && b.claimedBy !== me ? 1 : 0;
    return aOther - bOther || a.dueAt.getTime() - b.dueAt.getTime();
  });
}

export type CredentialDecision =
  | { action: "verify"; number: string; expiresAt: Date | null; checkedRegister: boolean; conditions?: string }
  | { action: "reject"; reason: string }
  | { action: "more-info"; reason: string };

export function credentialDecisionErrors(d: CredentialDecision, needsExpiry: boolean, now: Date): string[] {
  if (d.action === "verify") {
    const e: string[] = [];
    if (!d.checkedRegister) e.push("Confirm you checked it against the official source.");
    if (!d.number.trim()) e.push("Record the number you checked.");
    if (needsExpiry && (!d.expiresAt || d.expiresAt <= now)) e.push("Record a future expiry date.");
    return e;
  }
  return d.reason.trim().length < 10 ? ["Tell the worker why, in a sentence they can act on."] : [];
}

export type ReviewBand = "STRONG" | "READY" | "NEEDS_CONVERSATION";

export function interviewDecisionErrors(d: { band: ReviewBand | ""; note: string }): string[] {
  const e: string[] = [];
  if (!d.band) e.push("Choose a band.");
  if (d.note.trim().length < 15) e.push("Add a note on what you checked or discussed (15 characters or more).");
  return e;
}
