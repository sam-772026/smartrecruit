import type { InterviewResult, InterviewRole, Question, VideoResult } from "./rubric";

export interface AnsweredQuestion {
  question: Question;
  answer: string;
}

/** Thrown when the model declines or returns something unusable. Callers route the case to a human. */
export class AiUnavailableError extends Error {}

export interface AiProvider {
  name: string;
  scoreInterview(role: InterviewRole, answers: AnsweredQuestion[]): Promise<InterviewResult>;
  /** Takes text only. The video file is never sent to any model. */
  scoreVideoTranscript(prompt: string, transcript: string): Promise<VideoResult>;
}
