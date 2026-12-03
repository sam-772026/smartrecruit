/**
 * Scores a custom role interview against the answer guide staff wrote, without AI: the
 * "strong answer covers" points and the optional model answer for each question. It looks for
 * the guide's key words in the candidate's answer, so it rewards answers that cover the points
 * and can be fooled by wording; it is for trying the whole flow before AI scoring is switched on.
 * Words only: content and clarity, never how someone looks or sounds.
 */
import { withTemplateGuide, type CandidateAnswer, type RoleDefinition, type RoleQuestion, type RoleResult } from "./rubric";

const STOP = new Set(
  `about above after again against also although always another anything because been before being below between both cannot could does doing down during each either enough even ever every from further have having here hers herself himself into itself just least like make makes more most much must myself never none only other ours ourselves over own really same should some such than that their theirs them themselves then there these they this those through under until upon very want were what when where which while whom whose will with within without would your yours yourself yourselves the and for are but not you all any can had her was one our out has him his how its may new now see two who did get let put say she too use way i'd i'll i'm i've it's don't won't can't they're we'll we're you're shouldn't wouldn't couldn't
  answer answers candidate strong first make sure things thing something someone person people time well good also`.split(/\s+/),
);

/** Words that describe an answer rather than appear in one ("gives a specific example"). Ignored in key points. */
const META = new Set(
  `gives give specific example examples real knows know understands understand takes describes describe explains explain states state tells tell exactly clear clearly sense rather shows show mentions appropriate appropriately`.split(/\s+/).map((w) => w.slice(0, 5)),
);

/** Lower-case word stems: words of four or more letters, cut to five letters so "checking" matches "check". */
export function stems(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z']+/g) ?? [])
    .map((w) => w.replace(/'s$/, ""))
    .filter((w) => w.length >= 4 && !STOP.has(w))
    .map((w) => w.slice(0, 5));
}

/** A key point counts as covered when enough of its key words appear in the answer. */
export function coversPoint(point: string, answerStems: Set<string>): boolean {
  const all = [...new Set(stems(point))];
  const need = all.filter((w) => !META.has(w)).length ? all.filter((w) => !META.has(w)) : all;
  if (need.length === 0) return false;
  const hits = need.filter((w) => answerStems.has(w)).length;
  return hits >= (need.length <= 2 ? 1 : Math.ceil(need.length * 0.4));
}

/** Share of the model answer's key words the candidate also used, 0 to 1. */
export function modelOverlap(model: string, answerStems: Set<string>): number {
  const m = [...new Set(stems(model))];
  if (m.length === 0) return 0;
  return m.filter((w) => answerStems.has(w)).length / m.length;
}

export interface QuestionCheck {
  question: RoleQuestion;
  score: number;
  covered: string[];
  missed: string[];
  overlap: number | null;
  words: number;
}

export function checkAnswer(question: RoleQuestion, answer: string): QuestionCheck {
  const set = new Set(stems(answer));
  const covered = question.lookFor.filter((p) => coversPoint(p, set));
  const missed = question.lookFor.filter((p) => !covered.includes(p));
  const keyPoints = question.lookFor.length ? covered.length / question.lookFor.length : 0;
  const overlap = question.modelAnswer?.trim() ? modelOverlap(question.modelAnswer, set) : null;
  // A good answer in the candidate's own words shares about a third of the model answer's key words.
  // Key points are often written as descriptions, so the model answer counts for more when there is one.
  const coverage = overlap === null ? keyPoints : Math.max(keyPoints, 0.25 * keyPoints + 0.75 * Math.min(1, overlap / 0.35));
  const words = answer.trim().split(/\s+/).filter(Boolean).length;
  let score = Math.min(4, Math.max(1, 1 + Math.round(coverage * 3)));
  if (words < 12) score = Math.min(score, 2);
  return { question, score, covered, missed, overlap, words };
}

const short = (t: string, n = 70) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const list = (ns: number[]) => (ns.length === 1 ? `question ${ns[0]}` : `questions ${ns.slice(0, -1).join(", ")} and ${ns[ns.length - 1]}`);

/** Sharing a student's results or attendance without saying consent is needed. */
function privacyFlag(answers: CandidateAnswer[]): string | null {
  const all = answers.map((a) => a.answer).join(" ");
  const leak = [...all.matchAll(/\b(tell|give|share|send)\b[^.]{0,40}\b(results|marks|attendance)\b/gi)].some(
    (m) => {
      const before = all.slice(Math.max(0, m.index - 40), m.index + m[0].length);
      const rest = all.slice(m.index + m[0].length).split(/[.!?]/)[0];
      return !/\b(not|never|can'?t|cannot|won'?t|wouldn'?t|don'?t)\b/i.test(before) && !/\b(unless|consent|permission|authority)\b/i.test(rest);
    },
  );
  return leak ? "One answer suggests sharing a student's private information without consent." : null;
}

export function scoreAgainstGuide(def: RoleDefinition, answers: CandidateAnswer[]): RoleResult {
  const questions = def.questions.map((q) => withTemplateGuide(q, def.criteria));
  const checks = questions.map((q) => checkAnswer(q, answers.find((a) => a.questionId === q.id)?.answer ?? ""));
  const n = (q: RoleQuestion) => questions.indexOf(q) + 1;

  const answerScores = checks.map((c) => {
    const parts = [`Covers ${c.covered.length} of ${c.question.lookFor.length} key points.`];
    if (c.missed.length) parts.push(`Not mentioned: ${c.missed.slice(0, 3).join("; ")}.`);
    if (c.overlap !== null) parts.push(c.overlap >= 0.35 ? "Close to the model answer." : c.overlap >= 0.2 ? "Partly matches the model answer." : "Little in common with the model answer.");
    if (c.words < 12) parts.push("Very short answer.");
    return { questionId: c.question.id, score: c.score, comment: parts.join(" ") };
  });

  const criteria = def.criteria.map((cr) => {
    const linked = checks.filter((c) => c.question.criteria?.includes(cr.id));
    const from = linked.length ? linked : checks;
    const avg = from.reduce((s, c) => s + c.score, 0) / Math.max(1, from.length);
    return {
      criterionId: cr.id,
      score: Math.min(4, Math.max(1, Math.round(avg))),
      evidence: linked.length
        ? `From ${list(linked.map((c) => n(c.question)))}: average ${avg.toFixed(1)} of 4 against the answer guide.`
        : `No question is linked to this criterion, so this is the average across all answers (${avg.toFixed(1)} of 4).`,
    };
  });

  const totalPoints = checks.reduce((s, c) => s + c.question.lookFor.length, 0);
  const coveredPoints = checks.reduce((s, c) => s + c.covered.length, 0);
  const strong = checks.filter((c) => c.score >= 4);
  const weak = [...checks].filter((c) => c.score <= 2).sort((a, b) => a.score - b.score);

  const followUps = weak
    .filter((c) => c.missed.length)
    .slice(0, 3)
    .map((c) => `On question ${n(c.question)}: ask how they would handle "${short(c.missed[0], 90)}".`);
  if (followUps.length < 2) followUps.push("Walk us through a typical busy day in your last admin role.");
  if (followUps.length < 2) followUps.push("How do you check your own work for mistakes?");

  return {
    answers: answerScores,
    criteria,
    summary:
      `Checked against your answer guide, not AI: the answers cover ${coveredPoints} of ${totalPoints} key points. ` +
      (strong.length ? `Strongest on ${list(strong.map((c) => n(c.question)))}. ` : "") +
      (weak.length ? `Thinnest on ${list(weak.map((c) => n(c.question)))}. ` : "") +
      "Read the answers before deciding: this check matches key words, so good answers in different words can score lower.",
    strengths: strong.slice(0, 3).map((c) => `Covers the key points on: ${short(c.question.text)}`),
    concerns: weak.slice(0, 3).map((c) => `Missed key points on: ${short(c.question.text)}`),
    followUpQuestions: followUps.slice(0, 4),
    redFlag: privacyFlag(answers),
  };
}
