/**
 * Custom role interviews for the RTO's own hiring (e.g. an office administrator).
 * Staff write the questions and the scoring rubric; every candidate for a role gets the same
 * questions, so scores are comparable. The AI suggests scores from the words only, and a person
 * makes every decision. Pure logic, no database, so it is easy to test.
 */
import { z } from "zod";

export interface RoleQuestion {
  id: string;
  text: string;
  /** What a strong answer covers. Shown to the scorer and to staff, never to the candidate. */
  lookFor: string[];
  /** Optional example of a strong answer, written by staff. Never shown to the candidate. */
  modelAnswer?: string;
  /** Ids of the criteria this question gives evidence for. Used by the answer guide scorer. */
  criteria?: string[];
}

export interface Criterion {
  id: string;
  name: string;
  description: string;
  /** 1 nice to have, 2 important, 3 essential */
  weight: 1 | 2 | 3;
}

export interface RoleDefinition {
  title: string;
  intro: string;
  questions: RoleQuestion[];
  criteria: Criterion[];
}

export type CandidateAnswer = { questionId: string; answer: string; clipId?: string };

export const LIMITS = {
  minQuestions: 3,
  maxQuestions: 10,
  minCriteria: 2,
  maxCriteria: 8,
  minAnswerChars: 20,
  maxAnswerChars: 4000,
} as const;

export const WEIGHT_LABELS: Record<Criterion["weight"], string> = { 1: "Nice to have", 2: "Important", 3: "Essential" };

/**
 * Starting point for an RTO office administrator. Staff edit everything before sending links.
 * Questions are job-related scenarios from a training organisation's front office.
 */
export const OFFICE_ADMIN_TEMPLATE: RoleDefinition = {
  title: "Office administrator",
  intro:
    "Thanks for applying. This short interview has seven questions about situations that come up in our office. Answer each one in your own words, by typing or by recording a short video. Most people take 20 to 30 minutes, and you can stop and come back with the same link.",
  questions: [
    {
      id: "q-experience",
      text: "Tell us about the admin work you have done that is most like this role. Which systems did you use every day (for example a student or client database, Microsoft 365, a booking system), and roughly how much work did you handle?",
      lookFor: [
        "specific recent admin experience, not just job titles",
        "names the systems used and what they did in them",
        "gives a sense of volume or pace",
        "data entry, records, scheduling or reception experience",
      ],
      modelAnswer:
        "For the last three years I've been the administration officer at a community college. Every day I used the student management system to enter enrolments, update records and print results, plus Outlook, Word and Excel for letters and reports. I handled around 40 enrolments a week, answered the phones and front desk, booked rooms and trainers, and kept the filing up to date.",
      criteria: ["c-systems", "c-organisation"],
    },
    {
      id: "q-priorities",
      text: "It's 9 am on a Monday. A student is at the front desk upset that their certificate hasn't arrived, the phone is ringing, and a trainer emails asking you to print assessment packs for a class that starts at 9:30. What do you do, and in what order?",
      lookFor: [
        "acknowledges the student in person first and gives a clear next step",
        "lets the call go to voicemail or calls back promptly",
        "makes sure the 9:30 class is not held up",
        "asks a colleague for help if needed",
        "follows up the certificate and tells the student when they will hear back",
      ],
      modelAnswer:
        "I'd greet the student first, say I can see they're upset and that I'll look into it today, and ask them to take a seat for a minute. I'd let the phone go to voicemail and call back straight after. The 9:30 class can't be held up, so I'd print the assessment packs or ask a colleague to help with them. Then I'd check where the certificate is, give the student a clear answer or tell them when I'll call back, and return the missed call.",
      criteria: ["c-organisation", "c-service"],
    },
    {
      id: "q-accuracy",
      text: "While entering a new enrolment, you notice the student's USI doesn't match the name on their ID, and their date of birth looks like it was typed in the wrong order. What do you do?",
      lookFor: [
        "does not guess or change details without checking",
        "contacts the student to confirm, using the ID as evidence",
        "verifies the USI through the proper process before finalising",
        "notes what was changed and why",
        "understands that wrong records cause problems for certificates and reporting",
      ],
      modelAnswer:
        "I wouldn't guess or change anything without checking. I'd contact the student, compare the details with their ID, and verify the USI through the USI registry before finalising the enrolment. I'd note in the record what I changed and why, because wrong details cause problems with certificates and government reporting.",
      criteria: ["c-accuracy", "c-privacy"],
    },
    {
      id: "q-privacy",
      text: "A parent rings asking for their 19-year-old's attendance and assessment results. They say they are paying the fees. How do you handle the call?",
      lookFor: [
        "does not share the information without the student's written consent",
        "stays polite and explains why",
        "verifies identity before discussing anything",
        "offers a way forward, such as the student giving consent or calling themselves",
        "knows privacy obligations apply even when someone else pays",
      ],
      modelAnswer:
        "I'd politely explain that the student is an adult, so I can't share their attendance or results without the student's written consent, even though the parent pays the fees. I'd verify who I'm speaking with, and offer a way forward: the student can give consent in writing or call us themselves. That protects the student's privacy.",
      criteria: ["c-privacy", "c-service"],
    },
    {
      id: "q-complaint",
      text: "A student emails the office angry about a trainer, saying they were spoken to rudely in front of the class. How do you reply, and what happens next?",
      lookFor: [
        "replies promptly, acknowledges how they feel without taking sides",
        "does not promise an outcome or criticise the trainer",
        "explains the complaints process and timeframes",
        "passes it to the right manager and records the complaint",
        "keeps it confidential",
      ],
      modelAnswer:
        "I'd reply the same day, thank them for letting us know and say I understand they're upset, without taking sides or criticising the trainer. I wouldn't promise an outcome. I'd explain our complaints process and the timeframes, record the complaint, pass it to the right manager, and keep it confidential.",
      criteria: ["c-service", "c-privacy", "c-writing"],
    },
    {
      id: "q-email",
      text: "Write the email you would send to a student whose placement paperwork is due this Friday. Their first aid certificate is missing, and they can't start placement without it.",
      lookFor: [
        "clear subject and purpose in the first lines",
        "states exactly what is missing and the deadline",
        "explains the consequence without sounding threatening",
        "tells them how to send it and who to contact",
        "friendly, professional tone",
      ],
      modelAnswer:
        "Subject: Placement paperwork due this Friday: first aid certificate needed\n\nHi Alex,\n\nThanks for sending your placement paperwork. Your first aid certificate is still missing, and it is due by this Friday. Unfortunately you can't start placement without it. Please email a copy to admin@college.edu.au or bring it to reception. If you have any questions, call me on 9000 0000.\n\nKind regards,\nSam, Student Administration",
      criteria: ["c-writing", "c-service"],
    },
    {
      id: "q-mistake",
      text: "Tell us about a time you made a mistake at work. What happened, what did you do about it, and what did you change afterwards?",
      lookFor: [
        "a real, specific example",
        "takes ownership rather than blaming others",
        "fixed it or told the right person quickly",
        "describes a change in how they work afterwards",
      ],
      modelAnswer:
        "In my last job I sent an invoice to the wrong client because I picked the wrong name from a list. As soon as I noticed, I told my manager, apologised to both clients and sent the right invoice the same day. Since then I always check the client name and the total against the booking before sending, and it hasn't happened again.",
      criteria: ["c-ownership", "c-accuracy"],
    },
  ],
  criteria: [
    { id: "c-organisation", name: "Organisation and priorities", description: "Handles competing tasks calmly, decides what comes first and follows through.", weight: 3 },
    { id: "c-accuracy", name: "Accuracy and attention to detail", description: "Checks before changing records, notices errors, keeps proper notes.", weight: 3 },
    { id: "c-privacy", name: "Privacy and compliance", description: "Protects student information, follows process, knows when to escalate.", weight: 3 },
    { id: "c-service", name: "Student service and empathy", description: "Respectful and helpful with upset or confused people, gives clear next steps.", weight: 2 },
    { id: "c-writing", name: "Written communication", description: "Clear, well-organised and appropriately professional when writing to students. Judged on the email question and typed answers only.", weight: 2 },
    { id: "c-ownership", name: "Ownership and integrity", description: "Takes responsibility for mistakes and learns from them.", weight: 2 },
    { id: "c-systems", name: "Systems experience", description: "Has used databases, Microsoft 365 or similar tools in a busy office.", weight: 1 },
  ],
};

// ---------- Scorer output ----------

export const RoleResult = z.object({
  answers: z.array(
    z.object({
      questionId: z.string(),
      score: z.number().int().min(1).max(4).describe("How well the answer covers what a strong answer looks like. 1 weak, 4 excellent"),
      comment: z.string().describe("One sentence explaining the score, quoting or paraphrasing the answer"),
    }),
  ),
  criteria: z.array(
    z.object({
      criterionId: z.string(),
      score: z.number().int().min(1).max(4).describe("1 no evidence or concerning, 2 some evidence, 3 good evidence, 4 strong evidence"),
      evidence: z.string().describe("One sentence on which answers show this, or that there was little evidence"),
    }),
  ),
  summary: z.string().describe("Two or three plain-English sentences a hiring manager reads first. No personality judgements."),
  strengths: z.array(z.string()).describe("Up to three specific strengths shown in the answers"),
  concerns: z.array(z.string()).describe("Up to three specific gaps, phrased fairly"),
  followUpQuestions: z.array(z.string()).describe("Two to four questions to ask at the face-to-face interview to test the gaps or confirm the strengths"),
  redFlag: z
    .string()
    .nullable()
    .describe("Null unless an answer describes something seriously concerning for this role, such as sharing private information; then one sentence saying what"),
});
export type RoleResult = z.infer<typeof RoleResult>;

/** Drops anything the scorer made up and checks every question and criterion was scored. */
export function normaliseResult(def: Pick<RoleDefinition, "questions" | "criteria">, r: RoleResult): RoleResult {
  const qIds = new Set(def.questions.map((q) => q.id));
  const cIds = new Set(def.criteria.map((c) => c.id));
  const answers = def.questions.map((q) => r.answers.find((a) => a.questionId === q.id)).filter((a) => a !== undefined);
  const criteria = def.criteria.map((c) => r.criteria.find((x) => x.criterionId === c.id)).filter((x) => x !== undefined);
  if (answers.length !== qIds.size || criteria.length !== cIds.size) throw new IncompleteResultError();
  return {
    ...r,
    answers,
    criteria,
    strengths: r.strengths.slice(0, 3),
    concerns: r.concerns.slice(0, 3),
    followUpQuestions: r.followUpQuestions.slice(0, 4),
    redFlag: r.redFlag?.trim() ? r.redFlag.trim() : null,
  };
}

export class IncompleteResultError extends Error {
  constructor() {
    super("The AI didn't score every question and criterion");
  }
}

/** 0 to 100, weighted by how much each criterion matters to the role. All 1s is 0, all 4s is 100. */
export function roleScore(criteria: Criterion[], r: Pick<RoleResult, "criteria">): number {
  let got = 0;
  let max = 0;
  for (const c of criteria) {
    const s = r.criteria.find((x) => x.criterionId === c.id);
    if (!s) continue;
    got += c.weight * (s.score - 1);
    max += c.weight * 3;
  }
  return max ? Math.round((got / max) * 100) : 0;
}

export type RoleBand = "STRONG" | "CONSIDER" | "LOWER" | "CHECK";

/** A band is a sorting aid, never a rejection. "Check answers first" means a person should read them. */
export function roleBand(criteria: Criterion[], r: RoleResult): RoleBand {
  if (r.redFlag) return "CHECK";
  const essentialWeak = criteria.some((c) => c.weight === 3 && (r.criteria.find((x) => x.criterionId === c.id)?.score ?? 0) <= 1);
  const score = roleScore(criteria, r);
  if (essentialWeak) return score >= 40 ? "CHECK" : "LOWER";
  if (score >= 65) return "STRONG";
  if (score >= 40) return "CONSIDER";
  return "LOWER";
}

export const ROLE_BAND_LABELS: Record<RoleBand, string> = {
  STRONG: "Strong match",
  CONSIDER: "Worth a look",
  LOWER: "Weaker match",
  CHECK: "Check answers first",
};

export const ROLE_BAND_TONES: Record<RoleBand, "green" | "blue" | "grey" | "amber"> = {
  STRONG: "green",
  CONSIDER: "blue",
  LOWER: "grey",
  CHECK: "amber",
};

type Rankable = { status: string; score: number | null; submittedAt: Date | null; createdAt: Date };
const STATUS_ORDER: Record<string, number> = { SCORED: 0, NEEDS_HUMAN: 1, SUBMITTED: 2, STARTED: 3, INVITED: 4 };

/** Scored candidates first, highest score first; then those waiting on a person; then unfinished. */
export function rankCandidates<T extends Rankable>(list: T[]): T[] {
  return [...list].sort(
    (a, b) =>
      (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) ||
      (b.score ?? -1) - (a.score ?? -1) ||
      (a.submittedAt?.getTime() ?? a.createdAt.getTime()) - (b.submittedAt?.getTime() ?? b.createdAt.getTime()),
  );
}

/** Which question the candidate answers next, or null when all are answered. */
export function nextQuestion(questions: RoleQuestion[], answers: CandidateAnswer[]): RoleQuestion | null {
  return questions.find((q) => !answers.some((a) => a.questionId === q.id)) ?? null;
}

/** Saves or replaces an answer. Candidates answer in order but can change an earlier answer before submitting. */
export function withAnswer(questions: RoleQuestion[], answers: CandidateAnswer[], questionId: string, text: string, clipId?: string): CandidateAnswer[] {
  const q = questions.find((x) => x.id === questionId);
  if (!q) throw new AnswerError("That question isn't part of this interview.");
  const clean = text.trim().slice(0, LIMITS.maxAnswerChars);
  if (clean.length < LIMITS.minAnswerChars) throw new AnswerError("Please write a little more, at least a sentence or two.");
  const existing = answers.some((a) => a.questionId === questionId);
  if (!existing && nextQuestion(questions, answers)?.id !== questionId) throw new AnswerError("Please answer the questions in order.");
  const entry: CandidateAnswer = { questionId, answer: clean, ...(clipId ? { clipId } : {}) };
  const next = existing ? answers.map((a) => (a.questionId === questionId ? entry : a)) : [...answers, entry];
  return questions.map((qq) => next.find((a) => a.questionId === qq.id)).filter((a) => a !== undefined);
}

export class AnswerError extends Error {}

// ---------- Editing a role ----------

const slug = (prefix: string, i: number) => `${prefix}-${i + 1}-${Math.random().toString(36).slice(2, 6)}`;

/**
 * Validates staff edits. Rows left blank are dropped. Ids of existing rows are kept so that
 * answers stay linked; new rows get new ids.
 */
export function parseRoleForm(input: {
  title: string;
  intro: string;
  questions: { id?: string; text: string; lookFor: string; modelAnswer?: string; criteria?: string[] }[];
  criteria: { id?: string; name: string; description: string; weight: string | number }[];
}): { def: RoleDefinition; errors: string[] } {
  const errors: string[] = [];
  const title = input.title.trim().slice(0, 120);
  if (title.length < 3) errors.push("Give the role a title.");
  const intro = input.intro.trim().slice(0, 1500);
  const questions = input.questions
    .filter((q) => q.text.trim())
    .map((q, i) => ({
      id: q.id?.trim() || slug("q", i),
      text: q.text.trim().slice(0, 800),
      lookFor: q.lookFor.split("\n").map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean).slice(0, 8),
      ...guideFields(q.modelAnswer, q.criteria),
    }));
  if (questions.length < LIMITS.minQuestions || questions.length > LIMITS.maxQuestions) {
    errors.push(`Use between ${LIMITS.minQuestions} and ${LIMITS.maxQuestions} questions.`);
  }
  for (const q of questions) {
    if (q.text.length < 15) errors.push(`Question "${q.text}" is too short.`);
    if (q.lookFor.length === 0) errors.push(`Add at least one "what a strong answer covers" point for: "${q.text.slice(0, 50)}…"`);
  }
  const criteria = input.criteria
    .filter((c) => c.name.trim())
    .map((c, i) => {
      const w = Number(c.weight);
      return {
        id: c.id?.trim() || slug("c", i),
        name: c.name.trim().slice(0, 80),
        description: c.description.trim().slice(0, 300),
        weight: (w === 1 || w === 2 || w === 3 ? w : 2) as Criterion["weight"],
      };
    });
  if (criteria.length < LIMITS.minCriteria || criteria.length > LIMITS.maxCriteria) {
    errors.push(`Use between ${LIMITS.minCriteria} and ${LIMITS.maxCriteria} scoring criteria.`);
  }
  for (const c of criteria) if (!c.description) errors.push(`Describe what "${c.name}" means for this role.`);
  // A question can only point at criteria that still exist.
  const known = new Set(criteria.map((c) => c.id));
  for (const q of questions) if (q.criteria) q.criteria = q.criteria.filter((id) => known.has(id));
  const ids = [...questions.map((q) => q.id), ...criteria.map((c) => c.id)];
  if (new Set(ids).size !== ids.length) errors.push("Two rows have the same id. Reload the page and try again.");
  return { def: { title, intro, questions, criteria }, errors };
}

// ---------- Answer guide ----------

export const MAX_MODEL_ANSWER_CHARS = 3000;

function guideFields(modelAnswer: string | undefined, criteria: string[] | undefined): Pick<RoleQuestion, "modelAnswer" | "criteria"> {
  const m = (modelAnswer ?? "").trim().slice(0, MAX_MODEL_ANSWER_CHARS);
  const c = [...new Set((criteria ?? []).map((x) => x.trim()).filter(Boolean))];
  // An explicit blank is kept, so a cleared model answer stays cleared.
  return { ...(modelAnswer !== undefined ? { modelAnswer: m } : {}), ...(criteria !== undefined ? { criteria: c } : {}) };
}

/**
 * The model answer and the criteria a question gives evidence for. These only guide scoring and
 * never change what the candidate sees, so staff can refine them even after candidates have started
 * (then score again). Questions not in the form are left as they are.
 */
export function applyGuideEdits(def: Pick<RoleDefinition, "questions" | "criteria">, edits: { id: string; modelAnswer: string; criteria: string[] }[]): RoleQuestion[] {
  const known = new Set(def.criteria.map((c) => c.id));
  return def.questions.map((q) => {
    const e = edits.find((x) => x.id === q.id);
    if (!e) return q;
    const { modelAnswer: _m, criteria: _c, ...rest } = q;
    return { ...rest, ...guideFields(e.modelAnswer, e.criteria.filter((id) => known.has(id))) };
  });
}

/**
 * Roles made before the answer guide existed: questions that still match the office admin
 * template pick up its model answer and criteria until staff write their own.
 */
export function withTemplateGuide(q: RoleQuestion, criteria: Criterion[]): RoleQuestion {
  const t = OFFICE_ADMIN_TEMPLATE.questions.find((x) => x.id === q.id && x.text === q.text);
  if (!t) return q;
  const known = new Set(criteria.map((c) => c.id));
  return {
    ...q,
    modelAnswer: q.modelAnswer ?? t.modelAnswer,
    criteria: q.criteria ?? t.criteria?.filter((id) => known.has(id)),
  };
}
