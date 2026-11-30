import "server-only";
import { db } from "../db";
import { audit } from "../data";
import { saveVideoFile, removeVideoFile } from "../video-store";
import { transcribe } from "../transcribe";
import { nextQuestion } from "./rubric";
import { candidateAnswers, roleDef } from "./store";
import type { HiringRole, RoleCandidate } from "@prisma/client";

export const CLIP_MIN_SEC = 10;
export const CLIP_MAX_SEC = 180;

/**
 * Saves a recorded answer and returns it with a draft transcript for the candidate to check.
 * Until real speech-to-text is switched on (Amazon Transcribe in Sydney), the draft is empty and
 * the candidate types a short version of what they said, so nobody is scored on made-up captions.
 */
export async function createRoleClip(c: RoleCandidate & { role: HiringRole }, questionId: string, data: Buffer, mimeType: string, durationSec: number) {
  if (c.status !== "STARTED") throw new ClipError("This interview isn't open.");
  if (!c.role.allowVideo) throw new ClipError("Video answers aren't used for this role.");
  const def = roleDef(c.role);
  const answers = candidateAnswers(c);
  const answered = answers.some((a) => a.questionId === questionId);
  if (!answered && nextQuestion(def.questions, answers)?.id !== questionId) throw new ClipError("Please answer the questions in order.");
  // A new take replaces earlier unused takes of the same question.
  const used = new Set(answers.map((a) => a.clipId).filter(Boolean));
  const old = await db.roleAnswerClip.findMany({ where: { candidateId: c.id, questionId, deletedAt: null } });
  for (const o of old.filter((o) => !used.has(o.id))) {
    if (o.filePath) await removeVideoFile(o.filePath);
    await db.roleAnswerClip.update({ where: { id: o.id }, data: { filePath: null, deletedAt: new Date() } });
  }
  const rel = await saveVideoFile(`cand${c.id}`, data, mimeType);
  const t = await transcribe(rel, questionId);
  const text = t.provider === "stand-in captions" ? "" : t.text;
  const clip = await db.roleAnswerClip.create({ data: { candidateId: c.id, questionId, filePath: rel, mimeType, durationSec: durationSec || null, transcript: text } });
  await audit(`candidate:${c.id}`, "hiring.clip.uploaded", `roleclip:${clip.id}`, { questionId, bytes: data.length, transcriber: t.provider });
  return clip;
}

export class ClipError extends Error {}
