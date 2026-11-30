import { describe, expect, it } from "vitest";
import { QUESTIONS, interviewBand, interviewScore, reviewReason, type InterviewResult } from "./rubric";
import { stubProvider } from "./stub";

const result = (scores: [number, number, number][], unsafe = false): InterviewResult => ({
  answers: scores.map(([safety, personCentred, procedure], i) => ({ questionId: `q${i}`, safety, personCentred, procedure, comment: "" })),
  summary: "",
  strengths: [],
  developmentAreas: [],
  tags: [],
  unsafeAnswer: unsafe,
});

describe("interview banding", () => {
  it("weights safety double and scores out of 100", () => {
    expect(interviewScore(result([[4, 4, 4]]))).toBe(100);
    expect(interviewScore(result([[1, 1, 1]]))).toBe(25);
  });

  it("strong, ready and needs a conversation", () => {
    expect(interviewBand(result(Array(5).fill([4, 4, 3])))).toBe("STRONG");
    expect(interviewBand(result(Array(5).fill([3, 3, 3])))).toBe("READY");
    expect(interviewBand(result(Array(5).fill([2, 2, 2])))).toBe("NEEDS_CONVERSATION");
  });

  it("any unsafe answer means a human conversation, whatever the average", () => {
    expect(interviewBand(result([[4, 4, 4], [4, 4, 4], [1, 4, 4]]))).toBe("NEEDS_CONVERSATION");
    expect(interviewBand(result(Array(5).fill([4, 4, 4]), true))).toBe("NEEDS_CONVERSATION");
  });

  it("sends borderline results and about 10% of the rest to review", () => {
    expect(reviewReason(result(Array(5).fill([2, 2, 2])), "x")).toBe("Needs a conversation");
    const strong = result(Array(5).fill([4, 4, 4]));
    const sampled = Array.from({ length: 1000 }, (_, i) => reviewReason(strong, `worker-${i}`)).filter(Boolean).length;
    expect(sampled).toBeGreaterThan(60);
    expect(sampled).toBeLessThan(140);
  });
});

describe("stand-in scorer", () => {
  const qs = QUESTIONS.PERSONAL_CARE;

  it("flags an unsafe answer", async () => {
    const answers = qs.map((q) => ({ question: q, answer: q.id === "pc-incident" ? "I would just lift her up and put her back to bed, she said she was fine." : "I would stay calm, follow the care plan, report to the RN and document it." }));
    const r = await stubProvider.scoreInterview("PERSONAL_CARE", answers);
    expect(r.unsafeAnswer).toBe(true);
    expect(interviewBand(r)).toBe("NEEDS_CONVERSATION");
  });

  it("rates a thorough, safe answer set as ready or strong", async () => {
    const answers = qs.map((q) => ({ question: q, answer: `I would ${q.lookFor.join(", then ")}. I'd stay calm, reassure them and report to the RN and team leader, and document it.` }));
    const r = await stubProvider.scoreInterview("PERSONAL_CARE", answers);
    expect(r.unsafeAnswer).toBe(false);
    expect(["READY", "STRONG"]).toContain(interviewBand(r));
    expect(r.tags).toContain("escalates-appropriately");
  });

  it("scores video from text only and never penalises short, plain sentences", async () => {
    const r = await stubProvider.scoreVideoTranscript(
      "Introduce yourself and tell us why you chose care work.",
      "My name is Linh. I chose care work because I want to help people. I did my placement in a dementia unit. I speak Vietnamese and English. I like to make residents feel safe.",
    );
    expect(r.onTopic).toBe(true);
    expect(r.understood).toBe(4);
    expect(r.tags).toEqual(expect.arrayContaining(["mentions-dementia-experience", "speaks-other-languages"]));
  });
});
