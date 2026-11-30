/**
 * Trainer-verified skill badges. A trainer awards a badge after watching the student perform the
 * skill in a practical assessment. Badges count fully in matching; a completed unit alone counts 0.7.
 */
import { SKILL_LABELS, UNIT_SKILLS } from "./matching";

export const MIN_EVIDENCE_CHARS = 20;

/** The unit of competency that teaches a skill, if there is one. */
export function unitForSkill(skill: string): string | null {
  return Object.entries(UNIT_SKILLS).find(([, tags]) => tags.includes(skill))?.[0] ?? null;
}

export interface BadgeLike {
  skill: string;
  revokedAt: Date | null;
}

export interface BadgeRequest {
  skill: string;
  trainerName: string;
  evidence: string;
  observed: boolean;
}

/** Problems that stop a badge being awarded, plus non-blocking notes for the trainer. */
export function checkBadge(
  worker: { unitsCompleted: string[]; badges: BadgeLike[] },
  req: BadgeRequest,
): { errors: string[]; notes: string[] } {
  const errors: string[] = [];
  const notes: string[] = [];
  if (!SKILL_LABELS[req.skill]) errors.push("Choose a skill from the list.");
  if (req.trainerName.trim().length < 3) errors.push("Enter the trainer's full name.");
  if (!req.observed) errors.push("Confirm you observed the student perform this skill.");
  if (req.evidence.trim().length < MIN_EVIDENCE_CHARS) errors.push(`Describe the assessment in at least ${MIN_EVIDENCE_CHARS} characters.`);
  if (worker.badges.some((b) => b.skill === req.skill && !b.revokedAt)) errors.push("The student already holds this badge.");
  const unit = unitForSkill(req.skill);
  if (unit && !worker.unitsCompleted.includes(unit)) {
    notes.push(`${unit} isn't marked complete yet. That's fine if you assessed the skill during the unit.`);
  }
  return { errors, notes };
}

/** Only badges that haven't been withdrawn count anywhere. */
export function activeBadges<T extends BadgeLike>(badges: T[]): T[] {
  return badges.filter((b) => !b.revokedAt);
}
