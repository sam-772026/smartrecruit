"use server";
import { sendEmails } from "@/lib/email";
import { newShareCode } from "@/lib/member-auth";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { actorName } from "@/lib/staff";
import { OFFICE_ADMIN_TEMPLATE, applyGuideEdits, parseRoleForm } from "@/lib/hiring/rubric";
import { applyUrl, deleteCandidate, inviteCandidate, reissueLink, roleDef, roleLocked, scoreCandidate } from "@/lib/hiring/store";

const go = (path: string, params: Record<string, string> = {}) => redirect(Object.keys(params).length ? `${path}?${new URLSearchParams(params)}` : path);

const Settings = z.object({
  contactEmail: z.email("Enter an email candidates can contact about adjustments."),
  linkDays: z.coerce.number().int().min(3).max(60),
  retainDays: z.coerce.number().int().min(30).max(730),
});

function rows(fd: FormData, prefix: string, keys: string[]) {
  const out: Record<string, string>[] = [];
  for (let i = 0; i < 20; i++) {
    if (!fd.has(`${prefix}_${keys[0]}_${i}`)) continue;
    out.push(Object.fromEntries(keys.map((k) => [k, String(fd.get(`${prefix}_${k}_${i}`) ?? "")])));
  }
  return out;
}

/** Model answers and linked criteria, for every question row in the form. */
function guideRows(fd: FormData) {
  const out: { id: string; modelAnswer: string; criteria: string[] }[] = [];
  for (let i = 0; i < 20; i++) {
    if (!fd.has(`q_model_${i}`)) continue;
    out.push({ id: String(fd.get(`q_id_${i}`) ?? ""), modelAnswer: String(fd.get(`q_model_${i}`) ?? ""), criteria: fd.getAll(`q_crit_${i}`).map(String) });
  }
  return out;
}

export async function createRole() {
  const s = await requireSession("rto");
  const who = await actorName(`rto:${s.id}`);
  const t = OFFICE_ADMIN_TEMPLATE;
  const role = await db.hiringRole.create({
    data: { title: t.title, intro: t.intro, questions: t.questions as object[], criteria: t.criteria as object[], contactEmail: "admin@example.edu.au", createdBy: who, status: "CLOSED" },
  });
  await audit(who, "hiring.role.created", `role:${role.id}`);
  go(`/rto/hiring/${role.id}/edit`, { new: "1" });
}

export async function saveRole(fd: FormData) {
  const s = await requireSession("rto");
  const who = await actorName(`rto:${s.id}`);
  const id = String(fd.get("roleId"));
  const settings = Settings.safeParse({ contactEmail: fd.get("contactEmail"), linkDays: fd.get("linkDays"), retainDays: fd.get("retainDays") });
  if (!settings.success) go(`/rto/hiring/${id}/edit`, { error: settings.error!.issues[0].message });
  const locked = await roleLocked(id);
  const data: Record<string, unknown> = { ...settings.data, allowVideo: fd.get("allowVideo") === "on" };
  if (!locked) {
    const { def, errors } = parseRoleForm({
      title: String(fd.get("title") ?? ""),
      intro: String(fd.get("intro") ?? ""),
      questions: rows(fd, "q", ["id", "text", "look", "model"]).map((r, i) => ({ id: r.id, text: r.text, lookFor: r.look, modelAnswer: r.model, criteria: guideRows(fd)[i]?.criteria ?? [] })),
      criteria: rows(fd, "c", ["id", "name", "desc", "weight"]).map((r) => ({ id: r.id, name: r.name, description: r.desc, weight: r.weight })),
    });
    if (errors.length) go(`/rto/hiring/${id}/edit`, { error: errors.slice(0, 3).join(" ") });
    Object.assign(data, { title: def.title, intro: def.intro, questions: def.questions, criteria: def.criteria });
  } else {
    data.intro = String(fd.get("intro") ?? "").trim().slice(0, 1500);
    // The answer guide only steers scoring, so it can still be refined.
    const role = await db.hiringRole.findUniqueOrThrow({ where: { id } });
    data.questions = applyGuideEdits(roleDef(role), guideRows(fd).filter((g) => g.id)) as object[];
  }
  await db.hiringRole.update({ where: { id }, data });
  await audit(who, "hiring.role.updated", `role:${id}`, { locked });
  go(`/rto/hiring/${id}`, { saved: "1" });
}

/** A new version of a locked role, for changing questions after candidates have started. */
export async function copyRole(fd: FormData) {
  const s = await requireSession("rto");
  const who = await actorName(`rto:${s.id}`);
  const r = await db.hiringRole.findUniqueOrThrow({ where: { id: String(fd.get("roleId")) } });
  const copy = await db.hiringRole.create({
    data: {
      title: `${r.title} (copy)`, intro: r.intro, contactEmail: r.contactEmail, questions: r.questions as object[], criteria: r.criteria as object[],
      linkDays: r.linkDays, retainDays: r.retainDays, allowVideo: r.allowVideo, createdBy: who, status: "CLOSED",
    },
  });
  await audit(who, "hiring.role.copied", `role:${copy.id}`, { from: r.id });
  go(`/rto/hiring/${copy.id}/edit`);
}

export async function setRoleOpen(fd: FormData) {
  const s = await requireSession("rto");
  const who = await actorName(`rto:${s.id}`);
  const id = String(fd.get("roleId"));
  const open = fd.get("open") === "1";
  await db.hiringRole.update({ where: { id }, data: { status: open ? "OPEN" : "CLOSED" } });
  await audit(who, open ? "hiring.role.opened" : "hiring.role.closed", `role:${id}`);
  go(`/rto/hiring/${id}`);
}

const Invite = z.object({ name: z.string().trim().min(2, "Enter the candidate's name.").max(120), email: z.email("Enter the candidate's email.") });

export async function inviteAction(fd: FormData) {
  const s = await requireSession("rto");
  const who = await actorName(`rto:${s.id}`);
  const roleId = String(fd.get("roleId"));
  const p = Invite.safeParse({ name: fd.get("name"), email: String(fd.get("email") ?? "").trim() });
  if (!p.success) go(`/rto/hiring/${roleId}`, { error: p.error!.issues[0].message });
  const role = await db.hiringRole.findUniqueOrThrow({ where: { id: roleId } });
  if (role.status !== "OPEN") go(`/rto/hiring/${roleId}`, { error: "Open the role before inviting candidates." });
  const { candidate, token } = await inviteCandidate(roleId, p.data!.name, p.data!.email, who);
  const emailed = await sendEmails([{
    to: candidate.email,
    subject: `Your interview for ${role.title}`,
    text: `Hi ${candidate.name.split(" ")[0]},\n\nThanks for your interest in the ${role.title} role. Here is your private link to the interview questions. It works until ${new Date(Date.now() + role.linkDays * 86_400_000).toLocaleDateString("en-AU", { day: "numeric", month: "long" })}:\n\n${applyUrl(token)}\n\nIf you need an adjustment or another format, email ${role.contactEmail}.\n`,
  }]);
  go(`/rto/hiring/${roleId}`, { token, for: candidate.name, ...(emailed ? { emailed: "1" } : {}) });
}

/** Turns the role's public sign-up link on (a new address each time) or off. */
export async function setShareLink(fd: FormData) {
  const s = await requireSession("rto");
  const who = await actorName(`rto:${s.id}`);
  const id = String(fd.get("roleId"));
  const on = fd.get("on") === "1";
  await db.hiringRole.update({ where: { id }, data: { shareCode: on ? newShareCode() : null } });
  await audit(who, on ? "hiring.role.signup-link-on" : "hiring.role.signup-link-off", `role:${id}`);
  go(`/rto/hiring/${id}`);
}

export async function reissueAction(fd: FormData) {
  const s = await requireSession("rto");
  const who = await actorName(`rto:${s.id}`);
  const c = await db.roleCandidate.findUniqueOrThrow({ where: { id: String(fd.get("candidateId")) } });
  const token = await reissueLink(c.id, who);
  go(`/rto/hiring/${c.roleId}`, { token, for: c.name });
}

export async function decideAction(fd: FormData) {
  const s = await requireSession("rto");
  const who = await actorName(`rto:${s.id}`);
  const id = String(fd.get("candidateId"));
  const d = String(fd.get("decision"));
  const decision = d === "NEXT_ROUND" || d === "NOT_PROGRESSING" ? d : null;
  const c = await db.roleCandidate.update({
    where: { id },
    data: { decision, decidedBy: decision ? who : null, decidedAt: decision ? new Date() : null, staffNote: String(fd.get("staffNote") ?? "").trim().slice(0, 2000) || null },
  });
  await audit(who, "hiring.candidate.decided", `candidate:${id}`, { decision });
  revalidatePath(`/rto/hiring/${c.roleId}`);
  go(`/rto/hiring/${c.roleId}/c/${id}`, { saved: "1" });
}

export async function rescoreAction(fd: FormData) {
  await requireSession("rto");
  const id = String(fd.get("candidateId"));
  const c = await db.roleCandidate.findUniqueOrThrow({ where: { id }, include: { role: true } });
  if (c.status === "NEEDS_HUMAN" || c.status === "SUBMITTED" || c.status === "SCORED") await scoreCandidate(id);
  go(`/rto/hiring/${c.roleId}/c/${id}`);
}

export async function deleteCandidateAction(fd: FormData) {
  const s = await requireSession("rto");
  const who = await actorName(`rto:${s.id}`);
  const id = String(fd.get("candidateId"));
  const c = await db.roleCandidate.findUniqueOrThrow({ where: { id } });
  if (fd.get("confirm") !== "on") go(`/rto/hiring/${c.roleId}/c/${id}`, { error: "Tick the box to confirm." });
  await deleteCandidate(id, who);
  go(`/rto/hiring/${c.roleId}`, { deleted: "1" });
}


/** Scores every submitted candidate again, for example after changing the answer guide or switching on AI. */
export async function rescoreAllAction(fd: FormData) {
  const s = await requireSession("rto");
  const who = await actorName(`rto:${s.id}`);
  const roleId = String(fd.get("roleId"));
  const list = await db.roleCandidate.findMany({ where: { roleId, status: { in: ["SUBMITTED", "SCORED", "NEEDS_HUMAN"] } }, select: { id: true } });
  for (const c of list) await scoreCandidate(c.id);
  await audit(who, "hiring.role.rescored", `role:${roleId}`, { candidates: list.length });
  go(`/rto/hiring/${roleId}`, { rescored: String(list.length) });
}
