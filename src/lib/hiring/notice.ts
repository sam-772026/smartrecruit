import "server-only";

/** Facts for the candidate notice that depend on where the app is deployed. */
export function candidateNotice() {
  const provider = process.env.AI_PROVIDER ?? (process.env.ANTHROPIC_API_KEY ? "anthropic" : "stub");
  return {
    storedIn: process.env.DATA_LOCATION?.trim() || "Australia",
    // Bedrock runs in Sydney; the Anthropic API may process text outside Australia.
    aiOffshore: provider === "anthropic",
  };
}
