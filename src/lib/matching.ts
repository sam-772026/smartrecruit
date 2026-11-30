/**
 * Matching: hard compliance filters first, then a transparent score with plain-English reasons.
 * No protected attributes are inputs. Language is self-declared and only adds to a score.
 */
import { checkEligibility, type Blocker, type ShiftLike, type WorkerLike } from "./compliance";

export interface MatchWorker extends WorkerLike {
  name: string;
  lat: number;
  lng: number;
  languages: string[];
  skills: { skill: string; label: string; trainerName: string }[];
  unitsCompleted: string[];
  /** Completed shifts at the shift's facility. */
  priorShiftsHere: number;
  /** Completed shifts anywhere. */
  totalShifts: number;
  isFavourite: boolean;
  graduatedAt: Date | null;
}

export interface MatchShift extends ShiftLike {
  lat: number;
  lng: number;
  skills: string[];
  language: string | null;
}

export interface Match {
  workerId: string;
  name: string;
  score: number;
  reasons: string[];
  distanceKm: number;
}

export interface Excluded {
  workerId: string;
  name: string;
  blockers: Blocker[];
}

/** Units of competency that evidence a skill tag, for workers without a trainer badge. */
export const UNIT_SKILLS: Record<string, string[]> = {
  CHCAGE011: ["dementia-care"],
  CHCPAL003: ["palliative-care"],
  HLTHPS006: ["medication-assist"],
  CHCDIS011: ["behaviour-support"],
  HLTWHS005: ["hoist"],
};

export const SKILL_LABELS: Record<string, string> = {
  "dementia-care": "Dementia care",
  "palliative-care": "Palliative care",
  "medication-assist": "Medication assistance",
  "behaviour-support": "Positive behaviour support",
  hoist: "Manual handling with hoist",
  "peg-feeding": "PEG feeding",
  "high-intensity": "High intensity NDIS supports",
};

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const WEIGHTS = { skills: 40, familiarity: 20, travel: 20, language: 10, newGrad: 10 };

export function scoreWorker(w: MatchWorker, shift: MatchShift, now: Date): Match {
  const reasons: string[] = [];
  let score = 0;

  // Skills fit: trainer badges count fully, completed units count most of the way.
  if (shift.skills.length === 0) {
    score += WEIGHTS.skills;
  } else {
    let pts = 0;
    for (const tag of shift.skills) {
      const badge = w.skills.find((b) => b.skill === tag);
      const unit = w.unitsCompleted.find((u) => UNIT_SKILLS[u]?.includes(tag));
      if (badge) {
        pts += 1;
        reasons.push(`${badge.label} verified by trainer ${badge.trainerName}`);
      } else if (unit) {
        pts += 0.7;
        reasons.push(`Completed ${unit} (${SKILL_LABELS[tag] ?? tag})`);
      }
    }
    score += Math.round((pts / shift.skills.length) * WEIGHTS.skills);
  }

  // Familiarity.
  let fam = 0;
  if (w.isFavourite) {
    fam += 10;
    reasons.push("On your favourites list");
  }
  if (w.priorShiftsHere > 0) {
    fam += Math.min(10, w.priorShiftsHere * 4);
    reasons.push(`${w.priorShiftsHere} previous shift${w.priorShiftsHere > 1 ? "s" : ""} at this site`);
  }
  score += Math.min(WEIGHTS.familiarity, fam);

  // Travel: full points within 5 km, none beyond 40 km.
  const km = distanceKm(w, shift);
  score += Math.round(WEIGHTS.travel * Math.max(0, Math.min(1, (40 - km) / 35)));
  reasons.push(km < 1 ? "Under 1 km away" : `${Math.round(km)} km away`);

  // Language: positive match only, never a filter.
  if (shift.language && w.languages.some((l) => l.toLowerCase() === shift.language!.toLowerCase())) {
    score += WEIGHTS.language;
    reasons.push(`Speaks ${shift.language}`);
  }

  // Fairness: give new graduates a share of the offers so the pool doesn't lock to a few people.
  const recentGrad = w.graduatedAt && now.getTime() - w.graduatedAt.getTime() < 180 * 86_400_000;
  if (w.totalShifts < 3 && recentGrad) {
    score += WEIGHTS.newGrad;
    reasons.push("New graduate");
  }

  return { workerId: w.id, name: w.name, score: Math.min(100, score), reasons, distanceKm: km };
}

export function shortlist(
  workers: MatchWorker[],
  shift: MatchShift,
  now: Date,
  limit = 5,
): { matches: Match[]; excluded: Excluded[] } {
  const matches: Match[] = [];
  const excluded: Excluded[] = [];
  for (const w of workers) {
    const blockers = checkEligibility(w, shift);
    if (blockers.length) excluded.push({ workerId: w.id, name: w.name, blockers });
    else matches.push(scoreWorker(w, shift, now));
  }
  matches.sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm);
  return { matches: matches.slice(0, limit), excluded };
}
