"use server";

import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import { MIN_ANSWER_CHARS, deleteVideoRecord, finishInterview, saveAnswer, scoreVideo, startInterview } from "@/lib/screening";
import { QUESTIONS, type InterviewRole } from "@/lib/ai/rubric";
import { db } from "@/lib/db";
import { deleteAnswerClips, discardUnusedClips, usableClip } from "@/lib/answer-clips";
import { audit } from "@/lib/data";

export async function beginInterview() {
  const s = await requireSession("worker");
  await startInterview(s.id);
  redirect("/worker/interview");
}

export async function answerQuestion(formData: FormData) {
  const s = await requireSession("worker");
  const interviewId = String(formData.get("interviewId"));
  const questionId = String(formData.get("questionId"));
  const answer = String(formData.get("answer") ?? "");
  const clipId = String(formData.get("clipId") ?? "") || undefined;
  if (answer.trim().length < MIN_ANSWER_CHARS) redirect(`/worker/interview?short=1${clipId ? `&clip=${clipId}` : ""}`);
  if (clipId && !(await usableClip(s.id, interviewId, questionId, clipId))) redirect("/worker/interview?mode=video&gone=1");
  const it = await saveAnswer(s.id, interviewId, questionId, answer, clipId);
  if (!clipId) await discardUnusedClips(s.id, interviewId, questionId);
  const total = QUESTIONS[it.role as InterviewRole].length;
  if ((it.answers as unknown[]).length >= total) await finishInterview(s.id, interviewId);
  redirect("/worker/interview");
}

export async function submitTranscript(formData: FormData) {
  const s = await requireSession("worker");
  const videoId = String(formData.get("videoId"));
  const transcript = String(formData.get("transcript") ?? "");
  if (transcript.trim().split(/\s+/).length < 15) redirect(`/worker/video?step=transcript&id=${videoId}&short=1`);
  await scoreVideo(s.id, videoId, transcript);
  redirect("/worker/video?done=1");
}

export async function deleteVideo(formData: FormData) {
  const s = await requireSession("worker");
  const videoId = String(formData.get("videoId"));
  const v = await db.videoIntro.findUnique({ where: { id: videoId } });
  if (!v || v.workerId !== s.id) redirect("/worker/video");
  await deleteVideoRecord(videoId);
  const remaining = await db.videoIntro.count({ where: { workerId: s.id, status: "SCORED" } });
  if (remaining === 0) await db.worker.update({ where: { id: s.id }, data: { videoIntroDone: false } });
  await audit(`worker:${s.id}`, "video.deleted", `video:${videoId}`);
  redirect("/worker/video?deleted=1");
}

export async function deleteInterviewClips(formData: FormData) {
  const s = await requireSession("worker");
  const interviewId = String(formData.get("interviewId"));
  const it = await db.interview.findUnique({ where: { id: interviewId } });
  if (!it || it.workerId !== s.id || it.status === "IN_PROGRESS") redirect("/worker/interview");
  await deleteAnswerClips(s.id, interviewId);
  redirect("/worker/interview?clipsDeleted=1");
}
