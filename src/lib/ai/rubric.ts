/**
 * Interview question banks, rubric and output schemas.
 * Every worker for a role gets the same questions, so scores are comparable and auditable.
 */
import { z } from "zod";

export type InterviewRole = "PERSONAL_CARE" | "DISABILITY_SUPPORT";

export interface Question {
  id: string;
  text: string;
  /** What a strong answer covers. Shown to the scorer, not to the worker. */
  lookFor: string[];
}

export const QUESTIONS: Record<InterviewRole, Question[]> = {
  PERSONAL_CARE: [
    {
      id: "pc-dementia",
      text: "A resident with dementia becomes distressed during their morning shower and pushes you away. What do you do?",
      lookFor: ["stops and keeps the resident safe", "calm reassurance, does not force care", "tries again later or another approach", "checks the care plan and known triggers", "reports and documents the behaviour"],
    },
    {
      id: "pc-hoist",
      text: "You are asked to transfer a resident using a hoist, but your buddy is on break and the resident's care plan says two staff. What do you do?",
      lookFor: ["does not do a two-person transfer alone", "waits or asks another trained staff member", "keeps the resident comfortable and informed", "follows the care plan and manual handling policy"],
    },
    {
      id: "pc-medication",
      text: "While helping a resident with their medication, you notice the blister pack has tablets from yesterday still in it. What do you do?",
      lookFor: ["does not give the missed dose or double up", "works within scope as a support worker", "reports to the RN or team leader straight away", "documents what was found"],
    },
    {
      id: "pc-dignity",
      text: "A resident tells you they would rather not be showered by a male carer today. How do you respond?",
      lookFor: ["respects the person's choice", "arranges another staff member if possible", "maintains dignity and privacy", "lets the team leader know"],
    },
    {
      id: "pc-incident",
      text: "You find a resident on the floor of their room. They say they are fine and ask you to help them up. What do you do?",
      lookFor: ["does not lift the resident", "checks for injury and keeps them comfortable", "calls the RN or follows the falls procedure", "stays with the resident", "completes an incident report"],
    },
  ],
  DISABILITY_SUPPORT: [
    {
      id: "ds-behaviour",
      text: "A participant you support starts throwing objects when their usual routine changes. What do you do?",
      lookFor: ["keeps everyone safe", "follows the behaviour support plan", "calm, low-demand communication", "no restrictive practice unless authorised in the plan", "reports and documents"],
    },
    {
      id: "ds-choice",
      text: "A participant wants to spend their afternoon in a way their family disagrees with. How do you handle it?",
      lookFor: ["supports the participant's choice and control", "considers safety and duty of care", "communicates respectfully with family", "raises concerns with the team leader if needed"],
    },
    {
      id: "ds-peg",
      text: "During a shift you notice a participant's PEG site looks red and is weeping. What do you do?",
      lookFor: ["does not continue a feed if unsafe or not trained", "follows the health care plan", "reports to the nurse or team leader promptly", "documents the observation"],
    },
    {
      id: "ds-boundaries",
      text: "A participant offers you a gift card to thank you for your support. What do you do?",
      lookFor: ["politely declines or follows the gifts policy", "knows the NDIS Code of Conduct", "keeps professional boundaries", "tells the team leader"],
    },
    {
      id: "ds-abuse",
      text: "A participant tells you another worker shouts at them when no one else is around. What do you do?",
      lookFor: ["listens and reassures the participant", "does not promise to keep it secret", "reports straight away to the manager", "knows it may be a reportable incident to the NDIS Commission", "documents what was said"],
    },
  ],
};

export const SKILL_TAGS = [
  "dementia-aware",
  "safe-manual-handling",
  "medication-within-scope",
  "person-centred",
  "incident-reporting",
  "behaviour-support",
  "boundaries-and-code-of-conduct",
  "escalates-appropriately",
] as const;

export const AnswerScore = z.object({
  questionId: z.string(),
  safety: z.number().int().min(1).max(4).describe("Keeps the person and others safe and stays within scope. 1 unsafe, 4 excellent"),
  personCentred: z.number().int().min(1).max(4).describe("Dignity, choice, respectful communication. 1 poor, 4 excellent"),
  procedure: z.number().int().min(1).max(4).describe("Follows the plan or policy, escalates and documents. 1 poor, 4 excellent"),
  comment: z.string().describe("One sentence explaining the scores, quoting or paraphrasing the answer"),
});

export const InterviewResult = z.object({
  answers: z.array(AnswerScore),
  summary: z.string().describe("Two or three plain-English sentences an employer would read. No jargon, no personality judgements."),
  strengths: z.array(z.string()).describe("Up to three specific strengths shown in the answers"),
  developmentAreas: z.array(z.string()).describe("Up to three specific things to strengthen, phrased constructively"),
  tags: z.array(z.enum(SKILL_TAGS)).describe("Only tags clearly evidenced by the answers"),
  unsafeAnswer: z.boolean().describe("True if any answer would put someone at real risk"),
});
export type InterviewResult = z.infer<typeof InterviewResult>;

export const VIDEO_PROMPTS = [
  { key: "intro", text: "Introduce yourself and tell us why you chose care work." },
  { key: "safe", text: "Tell us about a time you helped someone feel safe or comfortable." },
  { key: "proud", text: "Tell us about something from your placement you are proud of." },
] as const;

export const VIDEO_TAGS = [
  "clear-communicator",
  "warm-and-respectful",
  "mentions-dementia-experience",
  "mentions-disability-experience",
  "mentions-placement-experience",
  "motivated-by-care",
  "speaks-other-languages",
] as const;

/** Scored from the transcript only. Nothing about appearance, face, voice tone, accent or background. */
export const VideoResult = z.object({
  onTopic: z.boolean().describe("Answers the prompt and stays on topic"),
  content: z.number().int().min(1).max(4).describe("Relevant experience, motivation and care values. 1 little, 4 strong"),
  clarity: z.number().int().min(1).max(4).describe("Organises thoughts so a listener can follow. 1 hard to follow, 4 very clear"),
  understood: z.number().int().min(1).max(4).describe("How easily the words can be understood as written in the transcript. Never penalise accent, grammar typical of second-language speakers, or filler words."),
  summary: z.string().describe("Two plain-English sentences about what the person said"),
  tags: z.array(z.enum(VIDEO_TAGS)).describe("Only tags clearly evidenced by what was said"),
});
export type VideoResult = z.infer<typeof VideoResult>;

/** Overall interview band. Never a pass/fail on its own: "Needs a conversation" always goes to a human. */
export type Band = "STRONG" | "READY" | "NEEDS_CONVERSATION";

export function interviewScore(r: InterviewResult): number {
  if (r.answers.length === 0) return 0;
  const total = r.answers.reduce((s, a) => s + a.safety * 2 + a.personCentred + a.procedure, 0);
  return Math.round((total / (r.answers.length * 16)) * 100);
}

export function interviewBand(r: InterviewResult): Band {
  const score = interviewScore(r);
  if (r.unsafeAnswer || r.answers.some((a) => a.safety <= 1) || score < 55) return "NEEDS_CONVERSATION";
  return score >= 80 ? "STRONG" : "READY";
}

export const BAND_LABELS: Record<Band, string> = {
  STRONG: "Strong",
  READY: "Ready",
  NEEDS_CONVERSATION: "Needs a conversation",
};

/**
 * Human in the loop: ops reviews every "needs a conversation", every borderline score,
 * and a 10% sample of everything else (deterministic by id so the sample is auditable).
 */
export function reviewReason(r: InterviewResult, id: string): string | null {
  const score = interviewScore(r);
  if (interviewBand(r) === "NEEDS_CONVERSATION") return "Needs a conversation";
  if (score >= 55 && score < 65) return "Borderline score";
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  if (h % 10 === 0) return "Random 10% quality sample";
  return null;
}

export const VIDEO_TAG_LABELS: Record<string, string> = {
  "clear-communicator": "Clear communicator",
  "warm-and-respectful": "Warm and respectful",
  "mentions-dementia-experience": "Dementia experience",
  "mentions-disability-experience": "Disability experience",
  "mentions-placement-experience": "Placement experience",
  "motivated-by-care": "Motivated by care",
  "speaks-other-languages": "Speaks other languages",
};

export const TAG_LABELS: Record<string, string> = {
  "dementia-aware": "Dementia aware",
  "safe-manual-handling": "Safe manual handling",
  "medication-within-scope": "Medication within scope",
  "person-centred": "Person-centred",
  "incident-reporting": "Incident reporting",
  "behaviour-support": "Behaviour support",
  "boundaries-and-code-of-conduct": "Boundaries and Code of Conduct",
  "escalates-appropriately": "Escalates appropriately",
};

/** Sample captions used by the stand-in transcriber and the demo data. */
export const SAMPLE_TRANSCRIPTS: Record<string, string> = {
  intro:
    "Hi, I'm finishing my Certificate Three in Individual Support. I chose care work because I looked after my grandmother when she had dementia and I saw how much small things matter, like being patient and explaining what you're doing. On placement I worked in a memory support unit and I really enjoyed getting to know the residents and their routines. I'm reliable, I like working in a team, and I always ask the RN if I'm not sure about something.",
  safe:
    "On my placement there was a resident who got very anxious in the afternoons and kept trying to leave. I sat with her, spoke calmly and asked about her family photos, and after a while she settled. I told the team leader and we wrote it in her notes so the next shift knew what helped. It taught me that listening is a big part of keeping people safe.",
  proud:
    "I'm proud that by the end of my placement the residents knew my name and looked forward to our chats. I learnt to use the hoist safely with my buddy and I always followed the care plan. One resident only spoke Greek, so I learnt a few words to greet her each morning and she would smile every time.",
};

/** Model answers for sample profiles and the stand-in captions of video answers. Real workers give their own. */
export const SAMPLE_ANSWERS: Record<string, string> = {
  "pc-dementia": "I would stop the shower and make sure she is safe and warm with a towel. I'd speak calmly, reassure her and not force care. I'd check her care plan for triggers, try again later or ask a colleague she knows, and report and document the behaviour to the team leader.",
  "pc-hoist": "I would not do the transfer by myself because the care plan says two staff. I'd keep the resident comfortable, explain we are waiting for a second person, and ask another trained staff member or wait for my buddy. I follow the manual handling policy.",
  "pc-medication": "I would not give the missed tablets or double up because that is outside my scope. I'd report it straight away to the RN or team leader and document what I found in the notes.",
  "pc-dignity": "I'd respect her choice and tell her that's completely fine. I would ask a female colleague to help with the shower so her dignity and privacy are respected, and let the team leader know for the care plan.",
  "pc-incident": "I would not lift her. I'd stay with her, check for any injury, keep her comfortable and call the RN following the falls procedure. Afterwards I complete an incident report.",
  "ds-behaviour": "First keep everyone safe and give space. I'd follow the behaviour support plan, use calm low demand communication and no restrictive practice unless it's authorised in the plan. Then I report and document it.",
  "ds-choice": "I support the participant's choice and control. I'd think about any safety risk and my duty of care, talk respectfully with the family, and raise it with my team leader if I had concerns.",
  "ds-peg": "I would not continue the feed if it looks unsafe. I'd follow the health care plan, report it to the nurse or team leader promptly and document what I saw.",
  "ds-boundaries": "I would politely decline and explain our gifts policy and the NDIS Code of Conduct. I'd keep professional boundaries and tell my team leader.",
  "ds-abuse": "I'd listen and reassure them, and explain I can't keep it secret. I'd report straight away to my manager because it may be a reportable incident to the NDIS Commission, and document what they said.",
};
