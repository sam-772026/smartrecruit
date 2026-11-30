import "server-only";
import type { AiProvider } from "./provider";
import { stubProvider } from "./stub";
import { claudeProvider } from "./claude";

/**
 * AI_PROVIDER=bedrock   Claude on AWS Bedrock (ap-southeast-2). Production.
 * AI_PROVIDER=anthropic Claude on the Anthropic API. Development.
 * AI_PROVIDER=stub      Stand-in scorer (default when nothing is configured).
 */
let cached: AiProvider | null = null;

export function getAi(): AiProvider {
  if (cached) return cached;
  const p = process.env.AI_PROVIDER ?? (process.env.ANTHROPIC_API_KEY ? "anthropic" : "stub");
  cached = p === "bedrock" ? claudeProvider("bedrock") : p === "anthropic" ? claudeProvider("anthropic") : stubProvider;
  return cached;
}

export { AiUnavailableError } from "./provider";
