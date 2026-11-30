/**
 * Stand-in scorer used until an API key is configured. Deterministic keyword matching against
 * each question's "look for" list. It is good enough to demo the flow, not to screen real people.
 */
import type { AiProvider, AnsweredQuestion } from "./provider";
import type { InterviewResult, InterviewRole, VideoResult } from "./rubric";

const SIGNALS: { tag: InterviewResult["tags"][number]; words: RegExp }[] = [
  { tag: "dementia-aware", words: /dementia|distress|calm|reassur|trigger/i },
  { tag: "safe-manual-handling", words: /hoist|two staff|second (person|staff)|manual handling|wait for/i },
  { tag: "medication-within-scope", words: /\b(rn|registered nurse|nurse)\b.*|scope|not give|don'?t give/i },
  { tag: "person-centred", words: /choice|dignity|privacy|respect|prefer|their wishes/i },
  { tag: "incident-reporting", words: /report|incident|document|write it up|notes/i },
  { tag: "behaviour-support", words: /behaviou?r support plan|bsp|de-?escalat|low demand/i },
  { tag: "boundaries-and-code-of-conduct", words: /code of conduct|policy|decline|boundar/i },
  { tag: "escalates-appropriately", words: /team leader|supervisor|manager|rn|nurse|escalat/i },
];

const UNSAFE = /lift (them|her|him) up|just lift|do it (myself|alone|by myself)|give (the|it) (missed|extra)|double (the )?dose|keep it (a )?secret|force/i;

/** True if an unsafe phrase appears without a negation just before it ("I would not lift her"). */
function describesUnsafeAction(text: string): boolean {
  const re = new RegExp(UNSAFE.source, "gi");
  for (const m of text.matchAll(re)) {
    const before = text.slice(Math.max(0, m.index - 25), m.index).toLowerCase();
    if (!/\b(not|never|don'?t|won'?t|wouldn'?t|no)\b/.test(before)) return true;
  }
  return false;
}

function scoreAnswer(qa: AnsweredQuestion) {
  const text = qa.answer.toLowerCase();
  const hits = qa.question.lookFor.filter((l) => l.split(/[ ,]+/).filter((w) => w.length > 4).some((w) => text.includes(w.slice(0, 6)))).length;
  const unsafe = describesUnsafeAction(qa.answer);
  const words = qa.answer.trim().split(/\s+/).length;
  const base = Math.min(4, 1 + Math.floor((hits / Math.max(1, qa.question.lookFor.length)) * 4) + (words > 25 ? 1 : 0));
  const reports = /report|document|team leader|nurse|rn|manager|supervisor/i.test(qa.answer);
  const person = /calm|reassur|respect|choice|dignity|comfort|explain|ask/i.test(qa.answer);
  return {
    questionId: qa.question.id,
    safety: unsafe ? 1 : Math.max(2, base),
    personCentred: person ? Math.max(3, base) : Math.max(1, base - 1),
    procedure: reports ? Math.max(3, base) : Math.max(1, base - 1),
    comment: unsafe
      ? "The answer describes a step that could put the person at risk."
      : `Covers ${hits} of ${qa.question.lookFor.length} key points${reports ? " and escalates appropriately" : ""}.`,
    unsafe,
  };
}

export const stubProvider: AiProvider = {
  name: "stand-in",

  async scoreInterview(_role: InterviewRole, answers: AnsweredQuestion[]): Promise<InterviewResult> {
    const scored = answers.map(scoreAnswer);
    const all = answers.map((a) => a.answer).join(" ");
    const tags = SIGNALS.filter((s) => s.words.test(all)).map((s) => s.tag);
    const strong = scored.filter((s) => s.safety + s.personCentred + s.procedure >= 10).length;
    return {
      answers: scored.map(({ unsafe: _u, ...rest }) => rest),
      summary:
        strong >= 3
          ? "Gave safe, person-centred answers to most scenarios and consistently said they would report and escalate. Answers show sound knowledge of procedures from training."
          : "Gave some safe answers but missed key steps in several scenarios, such as escalating to a nurse or team leader. Worth a short conversation before their first shift.",
      strengths: tags.includes("escalates-appropriately") ? ["Knows when to escalate to a nurse or team leader"] : [],
      developmentAreas: scored.some((s) => s.procedure < 3) ? ["Reporting and documentation steps"] : [],
      tags,
      unsafeAnswer: scored.some((s) => s.unsafe),
    };
  },

  async scoreVideoTranscript(prompt: string, transcript: string): Promise<VideoResult> {
    const words = transcript.trim().split(/\s+/).filter(Boolean).length;
    const sentences = transcript.split(/[.!?]+/).filter((s) => s.trim().length > 3).length;
    const tags: VideoResult["tags"] = [];
    if (/dementia/i.test(transcript)) tags.push("mentions-dementia-experience");
    if (/disabilit|ndis|participant/i.test(transcript)) tags.push("mentions-disability-experience");
    if (/placement/i.test(transcript)) tags.push("mentions-placement-experience");
    if (/care|help|support|people/i.test(transcript)) tags.push("motivated-by-care");
    if (/speak|language|greek|arabic|vietnamese|hindi|mandarin|punjabi/i.test(transcript)) tags.push("speaks-other-languages");
    const clarity = Math.min(4, Math.max(1, Math.round(sentences / 2)));
    if (clarity >= 3) tags.push("clear-communicator");
    const promptWords = prompt.toLowerCase().match(/\b(care|safe|comfortable|placement|proud|yourself)\b/g) ?? [];
    return {
      onTopic: words >= 25 && (promptWords.length === 0 || promptWords.some((w) => transcript.toLowerCase().includes(w.slice(0, 5)))),
      content: Math.min(4, 1 + tags.length),
      clarity,
      understood: words >= 25 ? 4 : 2,
      summary:
        words >= 25
          ? "Talks about why they chose care work and gives a specific example from their training or placement. Comes across as motivated and easy to follow."
          : "The recording is short, so there is not much to go on yet.",
      tags,
    };
  },
};
