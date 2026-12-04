import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { Prisma, type HiringRole, type RoleCandidate } from "@prisma/client";
import { db } from "../db";
import { audit } from "../data";
import { AiUnavailableError } from "../ai/provider";
import { removeVideoFile } from "../video-store";
import { getRoleScorer } from "./scorer";
import { privacyFacts } from "../privacy";
import { CANDIDATE_CONSENT_STATEMENT, noticeVersion } from "@/content/privacy";
import { roleBand, roleScore, withAnswer, type CandidateAnswer, type Criterion, type RoleDefinition, type RoleQuestion, type RoleResult } from "./rubric";

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export function roleDef(r: HiringRole): RoleDefinition {
  return { title: r.title, intro: r.intro, questions: r.questions as unknown as RoleQuestion[], criteria: r.criteria as unknown as Criterion[] };
}

export const candidateAnswers = (c: RoleCandidate) => (c.answers as CandidateAnswer[]) ?? [];
export const candidateResult = (c: RoleCandidate) => (c.result as RoleResult | null) ?? null;

/** Questions and rubric lock once anyone has started, so every candidate is scored the same way. */
export async function roleLocked(roleId: string) {
  return (await db.roleCandidate.count({ where: { roleId, status: { not: "INVITED" } } })) > 0;
}

export function applyUrl(token: string) {
  return `${process.env.APP_URL ?? "http://localhost:3000"}/apply/${token}`;
}

/** Creates the candidate and returns their private link token. Only its hash is stored. */
export async function inviteCandidate(roleId: string, name: string, email: string, actor: string, extra: { phone?: string | null; emailVerified?: boolean } = {}) {
  const role = await db.hiringRole.findUniqueOrThrow({ where: { id: roleId } });
  if (role.status !== "OPEN") throw new Error("This role is closed.");
  const token = randomBytes(24).toString("base64url");
  const now = new Date();
  const c = await db.roleCandidate.create({
    data: {
      roleId, name, email, invitedBy: actor, tokenHash: hash(token), linkIssuedAt: now,
      phone: extra.phone ?? null, emailVerifiedAt: extra.emailVerified ? now : null,
      expiresAt: new Date(now.getTime() + role.linkDays * 86_400_000),
      // Unfinished applications are cleared out too.
      deleteAfter: new Date(now.getTime() + (role.linkDays + role.retainDays) * 86_400_000),
    },
  });
  await audit(actor, extra.emailVerified ? "hiring.candidate.signed-up" : "hiring.candidate.invited", `candidate:${c.id}`, { roleId });
  return { candidate: c, token };
}

/**
 * A candidate who confirmed their email through the role's sign-up link. Picks up their unfinished
 * application if they have one (with a fresh link), or starts a new one. Returns null when there's
 * nothing to continue and they only asked to continue.
 */
export async function candidateFromSignup(role: HiringRole, email: string, details: { name?: string; phone?: string | null; consent?: boolean }, startNew: boolean) {
  const open = await db.roleCandidate.findFirst({ where: { roleId: role.id, email: { equals: email, mode: "insensitive" }, status: { in: ["INVITED", "STARTED"] } }, orderBy: { createdAt: "desc" } });
  if (open) {
    const token = await reissueLink(open.id, `candidate:${open.id}`);
    await db.roleCandidate.update({ where: { id: open.id }, data: { emailVerifiedAt: new Date(), ...(details.phone && !open.phone ? { phone: details.phone } : {}) } });
    if (open.status === "INVITED" && details.consent) await giveConsent(open);
    return { token, resumed: true };
  }
  if (!startNew || !details.name) return null;
  const { candidate, token } = await inviteCandidate(role.id, details.name, email, "sign-up link", { phone: details.phone, emailVerified: true });
  if (details.consent) await giveConsent(candidate);
  return { token, resumed: false };
}

export async function hasSubmitted(roleId: string, email: string) {
  return (await db.roleCandidate.count({ where: { roleId, email: { equals: email, mode: "insensitive" }, status: { in: ["SUBMITTED", "SCORED", "NEEDS_HUMAN"] } } })) > 0;
}

export function shareUrl(code: string) {
  return `${process.env.APP_URL ?? "http://localhost:3000"}/jobs/${code}`;
}

/** A new link replaces the old one, for a candidate who lost theirs or let it lapse. */
export async function reissueLink(candidateId: string, actor: string) {
  const c = await db.roleCandidate.findUniqueOrThrow({ where: { id: candidateId }, include: { role: true } });
  if (c.status !== "INVITED" && c.status !== "STARTED") throw new Error("This candidate has already submitted.");
  const token = randomBytes(24).toString("base64url");
  const now = new Date();
  await db.roleCandidate.update({
    where: { id: c.id },
    data: { tokenHash: hash(token), linkIssuedAt: now, expiresAt: new Date(now.getTime() + c.role.linkDays * 86_400_000), deleteAfter: new Date(now.getTime() + (c.role.linkDays + c.role.retainDays) * 86_400_000) },
  });
  await audit(actor, "hiring.candidate.link-reissued", `candidate:${c.id}`);
  return token;
}

export type LinkState = "open" | "expired" | "submitted" | "missing" | "closed";

export async function findCandidateByToken(token: string) {
  if (!/^[\w-]{16,64}$/.test(token)) return null;
  return db.roleCandidate.findUnique({ where: { tokenHash: hash(token) }, include: { role: true } });
}

export function linkState(c: (RoleCandidate & { role: HiringRole }) | null, now = new Date()): LinkState {
  if (!c) return "missing";
  if (c.status === "SUBMITTED" || c.status === "SCORED" || c.status === "NEEDS_HUMAN") return "submitted";
  if (c.role.status !== "OPEN") return "closed";
  if (!c.expiresAt || c.expiresAt < now) return "expired";
  return "open";
}

export async function openCandidate(token: string) {
  const c = await findCandidateByToken(token);
  return c && linkState(c) === "open" ? c : null;
}

export async function giveConsent(c: RoleCandidate) {
  if (c.status !== "INVITED") return;
  const version = noticeVersion(privacyFacts());
  await db.roleCandidate.update({ where: { id: c.id }, data: { status: "STARTED", consentAt: new Date(), consentVersion: version } });
  await audit(`candidate:${c.id}`, "hiring.candidate.consented", `candidate:${c.id}`, { version, statement: CANDIDATE_CONSENT_STATEMENT });
}

export async function saveCandidateAnswer(c: RoleCandidate & { role: HiringRole }, questionId: string, text: string, clipId?: string) {
  if (c.status !== "STARTED") throw new Error("This interview isn't open.");
  if (clipId) {
    const clip = await db.roleAnswerClip.findUnique({ where: { id: clipId } });
    if (!clip || clip.candidateId !== c.id || clip.questionId !== questionId || clip.deletedAt) clipId = undefined;
  }
  const answers = withAnswer(roleDef(c.role).questions, candidateAnswers(c), questionId, text, clipId);
  await db.roleCandidate.update({ where: { id: c.id }, data: { answers } });
  await discardUnusedClips(c.id, answers);
}

async function discardUnusedClips(candidateId: string, answers: CandidateAnswer[]) {
  const used = new Set(answers.map((a) => a.clipId).filter(Boolean));
  const clips = await db.roleAnswerClip.findMany({ where: { candidateId, deletedAt: null } });
  // Keep the newest take of an unanswered question; it may be on its way to being used.
  const answered = new Set(answers.map((a) => a.questionId));
  for (const clip of clips) if (!used.has(clip.id) && answered.has(clip.questionId)) await removeClip(clip.id, clip.filePath);
}

async function removeClip(id: string, filePath: string | null) {
  if (filePath) await removeVideoFile(filePath);
  await db.roleAnswerClip.update({ where: { id }, data: { filePath: null, deletedAt: new Date() } });
}

/** Submits and scores. If the AI can't score, staff read the answers themselves; the candidate never waits on it. */
export async function submitCandidate(c: RoleCandidate & { role: HiringRole }) {
  const def = roleDef(c.role);
  const answers = candidateAnswers(c);
  if (answers.length < def.questions.length) throw new Error("Please answer every question first.");
  const done = await db.roleCandidate.updateMany({
    where: { id: c.id, status: "STARTED" },
    data: { status: "SUBMITTED", submittedAt: new Date(), tokenHash: null, deleteAfter: new Date(Date.now() + c.role.retainDays * 86_400_000) },
  });
  if (!done.count) return;
  await audit(`candidate:${c.id}`, "hiring.candidate.submitted", `candidate:${c.id}`);
  await scoreCandidate(c.id);
}

export async function scoreCandidate(candidateId: string) {
  const c = await db.roleCandidate.findUniqueOrThrow({ where: { id: candidateId }, include: { role: true } });
  const def = roleDef(c.role);
  const scorer = getRoleScorer();
  try {
    const result = await scorer.score(def, candidateAnswers(c));
    await db.roleCandidate.update({
      where: { id: c.id },
      data: { status: "SCORED", result, score: roleScore(def.criteria, result), band: roleBand(def.criteria, result), provider: scorer.name, scoredAt: new Date() },
    });
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    await db.roleCandidate.update({ where: { id: c.id }, data: { status: "NEEDS_HUMAN", provider: scorer.name, result: Prisma.DbNull, score: null, band: null } });
  }
  await audit("system", "hiring.candidate.scored", `candidate:${c.id}`, { provider: scorer.name });
}

/** Deletes everything about a candidate: answers, recordings and scores. Only an audit line remains. */
export async function deleteCandidate(candidateId: string, actor: string) {
  const clips = await db.roleAnswerClip.findMany({ where: { candidateId } });
  for (const clip of clips) if (clip.filePath) await removeVideoFile(clip.filePath);
  await db.roleCandidate.delete({ where: { id: candidateId } });
  await audit(actor, "hiring.candidate.deleted", `candidate:${candidateId}`);
}

/** Daily retention sweep. */
export async function purgeExpiredCandidates(now = new Date()) {
  const due = await db.roleCandidate.findMany({ where: { deleteAfter: { lt: now } }, select: { id: true } });
  for (const c of due) await deleteCandidate(c.id, "system:retention");
  return due.length;
}
