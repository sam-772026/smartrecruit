import "server-only";
import { GUIDE_SCORER, getRoleScorer } from "./scorer";

/** Facts for the candidate notice that depend on where the app is deployed. */
export function candidateNotice() {
  const scorer = getRoleScorer().name;
  const ai = scorer !== GUIDE_SCORER;
  return {
    // Without AI, answers are checked against the hiring team's own answer guide on our server.
    ai,
    storedIn: process.env.DATA_LOCATION?.trim() || "Australia",
    // Bedrock runs in Sydney; the Anthropic API may process text outside Australia.
    aiOffshore: scorer.startsWith("claude:anthropic"),
  };
}
