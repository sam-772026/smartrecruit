import "server-only";
import { db } from "./db";
import { audit } from "./data";
import { saveVideoFile, removeVideoFile } from "./video-store";
import { transcribe } from "./transcribe";
import { QUESTIONS, type InterviewRole } from "./ai/rubric";
import type { StoredAnswer } from "./screening";

/** Spoken answers can be short; the transcript still has to meet the written minimum. */
export const ANSWER_MIN_SEC = 10;
export const ANSWER_MAX_SEC = 180;

/** Saves a recorded answer to the current question and returns the clip with stand-in or machine captions. */
export async function createAnswerClip(workerId: string, interviewId: string, questionId: string, data: Buffer, mimeType: string, durationSec: number) {
  const it = await db.interview.findUnique({ where: { id: interviewId } });
  if (!it || it.workerId !== workerId || it.status !== "IN_PROGRESS") throw new ClipError("This interview isn't open.");
  const answers = (it.answers as StoredAnswer[]) ?? [];
  const expected = QUESTIONS[it.role as InterviewRole][answers.length];
  if (!expected || expected.id !== questionId) throw new ClipError("That question has already been answered.");
  // A new take replaces any earlier unused take for the same question.
  await discardUnusedClips(workerId, interviewId, questionId);
  const rel = await saveVideoFile(workerId, data, mimeType);
  const t = await transcribe(rel, questionId);
  const clip = await db.answerClip.create({
    data: {
      workerId, interviewId, questionId, filePath: rel, mimeType, durationSec: durationSec || null, transcript: t.text,
      consentAt: new Date(), deleteAfter: new Date(Date.now() + 365 * 86_400_000),
    },
  });
  await audit(`worker:${workerId}`, "interview.clip.uploaded", `clip:${clip.id}`, { questionId, bytes: data.length, transcriber: t.provider });
  return clip;
}

/** A clip the worker can attach to their answer for this question. */
export async function usableClip(workerId: string, interviewId: string, questionId: string, clipId: string) {
  const c = await db.answerClip.findUnique({ where: { id: clipId } });
  return c && c.workerId === workerId && c.interviewId === interviewId && c.questionId === questionId && c.filePath ? c : null;
}

export async function discardUnusedClips(workerId: string, interviewId: string, questionId: string) {
  const it = await db.interview.findUniqueOrThrow({ where: { id: interviewId } });
  const used = new Set(((it.answers as StoredAnswer[]) ?? []).map((a) => a.clipId).filter(Boolean));
  const old = await db.answerClip.findMany({ where: { workerId, interviewId, questionId, deletedAt: null } });
  for (const c of old.filter((c) => !used.has(c.id))) await removeClip(c.id, c.filePath);
}

async function removeClip(id: string, filePath: string | null) {
  if (filePath) await removeVideoFile(filePath);
  await db.answerClip.update({ where: { id }, data: { filePath: null, deletedAt: new Date() } });
}

/** Deletes the recordings of an interview. The transcripts stay, because they are the answers that were scored. */
export async function deleteAnswerClips(workerId: string, interviewId: string) {
  const clips = await db.answerClip.findMany({ where: { workerId, interviewId, deletedAt: null } });
  for (const c of clips) await removeClip(c.id, c.filePath);
  if (clips.length) await audit(`worker:${workerId}`, "interview.clips.deleted", `interview:${interviewId}`, { count: clips.length });
  return clips.length;
}

export class ClipError extends Error {}
