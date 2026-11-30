import "server-only";
import { SAMPLE_ANSWERS, SAMPLE_TRANSCRIPTS as SAMPLES } from "./ai/rubric";

/**
 * Speech to text for video intros and spoken interview answers. Claude reads text, not audio, so a transcription service sits in front.
 * Production: Amazon Transcribe in ap-southeast-2 (milestone 5, needs the AWS account), with Australian
 * English and custom vocabulary for care terms. Until then the stand-in returns sample captions that the
 * worker checks and corrects before anything is scored, so the transcript is always theirs.
 */

export async function transcribe(_file: string | null, promptKey: string): Promise<{ text: string; provider: string }> {
  return { text: SAMPLES[promptKey] ?? SAMPLE_ANSWERS[promptKey] ?? SAMPLES.intro, provider: "stand-in captions" };
}
