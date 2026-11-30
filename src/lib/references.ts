/**
 * Placement references. The RTO or the student asks the placement supervisor for a short reference
 * through a one-time link. No login is needed; the link expires after 21 days and works once.
 */
import { z } from "zod";

export const REFERENCE_LINK_DAYS = 21;

export const RATING_LABELS = {
  reliability: "Reliable and on time",
  careQuality: "Safe, kind care",
  teamwork: "Works well with the team",
  communication: "Communicates clearly",
} as const;
export type RatingKey = keyof typeof RATING_LABELS;

export const SCALE = ["", "Not yet", "Developing", "Good", "Excellent"] as const;

export const REHIRE_LABELS = { YES: "Would hire again", UNSURE: "Not sure", NO: "Would not hire again" } as const;

const rating = z.coerce.number().int().min(1).max(4);
export const ReferenceForm = z.object({
  reliability: rating,
  careQuality: rating,
  teamwork: rating,
  communication: rating,
  wouldRehire: z.enum(["YES", "UNSURE", "NO"]),
  comment: z.string().trim().max(1000),
  supervisorRole: z.string().trim().min(2, "Enter your role").max(80),
  confirm: z.literal("on", { message: "Confirm you supervised this student" }),
});
export type ReferenceAnswers = z.infer<typeof ReferenceForm>;

export interface ReferenceLike {
  status: "REQUESTED" | "SUBMITTED" | "DECLINED" | "EXPIRED";
  expiresAt: Date | null;
  submittedAt: Date | null;
}

/** "unsent" means the student asked and RTO staff haven't issued the supervisor's link yet. */
export function linkState(ref: ReferenceLike, now: Date): "unsent" | "open" | "used" | "expired" {
  if (ref.status !== "REQUESTED") return ref.status === "EXPIRED" ? "expired" : "used";
  if (!ref.expiresAt) return "unsent";
  return ref.expiresAt <= now ? "expired" : "open";
}

/** Short reasons used on the shortlist; empty unless the supervisor would hire again. */
export function referenceReasons(
  ref: { status: string; wouldRehire: string | null; facilityName: string; facilityId: string | null },
  shiftFacilityId: string | null,
): { reasons: string[]; sameSite: boolean } {
  if (ref.status !== "SUBMITTED" || ref.wouldRehire !== "YES") return { reasons: [], sameSite: false };
  const sameSite = !!shiftFacilityId && ref.facilityId === shiftFacilityId;
  return {
    reasons: [sameSite ? "Did their placement here and the supervisor would hire again" : `Placement supervisor at ${ref.facilityName} would hire again`],
    sameSite,
  };
}

export function averageRating(r: Record<RatingKey, number | null>): number | null {
  const v = (Object.keys(RATING_LABELS) as RatingKey[]).map((k) => r[k]).filter((x): x is number => typeof x === "number");
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
}
