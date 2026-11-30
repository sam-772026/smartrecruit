import "server-only";
import { db } from "./db";
import { openTask } from "./review";
import { audit } from "./data";
import { getAi, AiUnavailableError } from "./ai";
import { QUESTIONS, interviewBand, interviewScore, reviewReason, type InterviewResult, type InterviewRole, VIDEO_PROMPTS, type VideoResult } from "./ai/rubric";
import { Prisma, type Worker, type Cohort } from "@prisma/client";

/** clipId is set when the worker spoke their answer; `answer` is then the transcript they checked. */
export type StoredAnswer = { questionId: string; answer: string; clipId?: string };

/** Which question bank a worker gets: disability support for Cert IV disability students or DSW-only workers. */
export function interviewRoleFor(w: Worker & { cohort: Cohort | null }): InterviewRole {
  if (w.qualifiedRoles.includes("PERSONAL_CARE")) return "PERSONAL_CARE";
  if (w.qualifiedRoles.includes("DISABILITY_SUPPORT")) return "DISABILITY_SUPPORT";
  return w.cohort?.course.includes("Disability") ? "DISABILITY_SUPPORT" : "PERSONAL_CARE";
}

export async function latestInterview(workerId: string) {
  return db.interview.findFirst({ where: { workerId }, orderBy: { createdAt: "desc" } });
}

export async function startInterview(workerId: string) {
  const existing = await db.interview.findFirst({ where: { workerId, status: "IN_PROGRESS" } });
  if (existing) return existing;
  const w = await db.worker.findUniqueOrThrow({ where: { id: workerId }, include: { cohort: true } });
  const it = await db.interview.create({ data: { workerId, role: interviewRoleFor(w) } });
  await audit(`worker:${workerId}`, "interview.started", `interview:${it.id}`);
  return it;
}

export const MIN_ANSWER_CHARS = 30;

export async function saveAnswer(workerId: string, interviewId: string, questionId: string, answer: string, clipId?: string) {
  const it = await db.interview.findUniqueOrThrow({ where: { id: interviewId } });
  if (it.workerId !== workerId || it.status !== "IN_PROGRESS") throw new Error("Interview not open");
  const qs = QUESTIONS[it.role as InterviewRole];
  const answers = (it.answers as StoredAnswer[]) ?? [];
  const expected = qs[answers.length];
  if (!expected || expected.id !== questionId) return it; // stale form resubmission
  answers.push({ questionId, answer: answer.trim().slice(0, 4000), ...(clipId ? { clipId } : {}) });
  return db.interview.update({ where: { id: interviewId }, data: { answers } });
}

/** Score the finished interview. If the AI can't, a person scores it instead; the worker is never blocked by an outage. */
export async function finishInterview(workerId: string, interviewId: string) {
  const it = await db.interview.findUniqueOrThrow({ where: { id: interviewId } });
  if (it.workerId !== workerId || it.status !== "IN_PROGRESS") return it;
  const role = it.role as InterviewRole;
  const qs = QUESTIONS[role];
  const answers = it.answers as StoredAnswer[];
  if (answers.length < qs.length) throw new Error("Interview not finished");
  const ai = getAi();
  const paired = answers.map((a) => ({ question: qs.find((q) => q.id === a.questionId)!, answer: a.answer }));

  let updated;
  try {
    const result = await ai.scoreInterview(role, paired);
    const reason = reviewReason(result, it.id);
    updated = await db.interview.update({
      where: { id: interviewId },
      data: {
        status: "COMPLETED",
        result,
        score: interviewScore(result),
        band: interviewBand(result),
        reviewReason: reason,
        provider: ai.name,
        completedAt: new Date(),
      },
    });
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    updated = await db.interview.update({
      where: { id: interviewId },
      data: { status: "NEEDS_HUMAN", reviewReason: err.message, provider: ai.name, completedAt: new Date() },
    });
  }
  await db.worker.update({ where: { id: workerId }, data: { interviewDone: true } });
  if (updated.reviewReason) await openTask(db, "INTERVIEW", interviewId, workerId, updated.reviewReason);
  await audit(`worker:${workerId}`, "interview.completed", `interview:${interviewId}`, { status: updated.status, band: updated.band, provider: ai.name });
  return updated;
}

export function interviewResult(it: { result: unknown }): InterviewResult | null {
  return (it.result as InterviewResult) ?? null;
}

// ---------- Video intro ----------

export function videoPrompt(key: string) {
  return VIDEO_PROMPTS.find((p) => p.key === key) ?? VIDEO_PROMPTS[0];
}

export async function latestVideo(workerId: string) {
  return db.videoIntro.findFirst({ where: { workerId, NOT: { status: "DELETED" } }, orderBy: { createdAt: "desc" } });
}

/** Score a submitted transcript. Only text reaches the scorer; the clip itself is never sent to any model. */
export async function scoreVideo(workerId: string, videoId: string, transcript: string) {
  const v = await db.videoIntro.findUniqueOrThrow({ where: { id: videoId } });
  if (v.workerId !== workerId) throw new Error("Not yours");
  const ai = getAi();
  const clean = transcript.trim().slice(0, 6000);
  let data;
  try {
    const result: VideoResult = await ai.scoreVideoTranscript(v.promptText, clean);
    data = { transcript: clean, result, status: "SCORED", provider: ai.name };
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) throw err;
    data = { transcript: clean, status: "NEEDS_HUMAN", provider: ai.name };
  }
  // Only one live video per worker: retire older ones and their files.
  const older = await db.videoIntro.findMany({ where: { workerId, id: { not: videoId }, NOT: { status: "DELETED" } } });
  for (const o of older) await deleteVideoRecord(o.id);
  const updated = await db.videoIntro.update({ where: { id: videoId }, data });
  await db.worker.update({ where: { id: workerId }, data: { videoIntroDone: true } });
  if (updated.status === "NEEDS_HUMAN") await openTask(db, "VIDEO", videoId, workerId, "The AI couldn't assess this transcript");
  await audit(`worker:${workerId}`, "video.scored", `video:${videoId}`, { status: updated.status, provider: ai.name });
  return updated;
}

export async function deleteVideoRecord(videoId: string) {
  const { removeVideoFile } = await import("./video-store");
  const v = await db.videoIntro.findUnique({ where: { id: videoId } });
  if (!v) return;
  if (v.filePath) await removeVideoFile(v.filePath);
  await db.reviewTask.updateMany({ where: { kind: "VIDEO", subjectId: videoId, status: "OPEN" }, data: { status: "DONE", outcome: "deleted-by-worker", closedBy: `worker:${v.workerId}`, closedAt: new Date() } });
  await db.videoIntro.update({ where: { id: videoId }, data: { status: "DELETED", filePath: null, transcript: null, result: Prisma.DbNull } });
}
