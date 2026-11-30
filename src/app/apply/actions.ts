"use server";
import { redirect } from "next/navigation";
import { AnswerError } from "@/lib/hiring/rubric";
import { deleteCandidate, giveConsent, openCandidate, saveCandidateAnswer, submitCandidate } from "@/lib/hiring/store";

/** Every action re-checks the candidate's private link; it is their only credential. */
async function candidate(fd: FormData) {
  const token = String(fd.get("token") ?? "");
  const c = await openCandidate(token);
  if (!c) redirect(`/apply/${encodeURIComponent(token)}`);
  return { token, c: c! };
}

export async function consentAction(fd: FormData) {
  const { token, c } = await candidate(fd);
  if (fd.get("consent") !== "on") redirect(`/apply/${token}?error=${encodeURIComponent("Please tick the box to continue.")}`);
  await giveConsent(c);
  redirect(`/apply/${token}`);
}

export async function answerAction(fd: FormData) {
  const { token, c } = await candidate(fd);
  const questionId = String(fd.get("questionId") ?? "");
  const clipId = String(fd.get("clipId") ?? "") || undefined;
  try {
    await saveCandidateAnswer(c, questionId, String(fd.get("answer") ?? ""), clipId);
  } catch (e) {
    if (!(e instanceof AnswerError)) throw e;
    const back = new URLSearchParams({ error: e.message, edit: questionId, draft: String(fd.get("answer") ?? "").slice(0, 3000) });
    if (clipId) back.set("clip", clipId);
    redirect(`/apply/${token}?${back}`);
  }
  redirect(`/apply/${token}`);
}

export async function submitAction(fd: FormData) {
  const { c } = await candidate(fd);
  await submitCandidate(c);
  redirect("/apply/done");
}

export async function withdrawAction(fd: FormData) {
  const { token, c } = await candidate(fd);
  if (fd.get("confirm") !== "on") redirect(`/apply/${token}?error=${encodeURIComponent("Tick the box to confirm you want to withdraw.")}`);
  await deleteCandidate(c.id, `candidate:${c.id}`);
  redirect("/apply/done?withdrawn=1");
}
