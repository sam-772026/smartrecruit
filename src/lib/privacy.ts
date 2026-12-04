import "server-only";
import { candidateNotice } from "./hiring/notice";
import type { PrivacyFacts } from "@/content/privacy";

/** The deployment facts the privacy notice depends on (see deploy/env.example). */
export function privacyFacts(): PrivacyFacts {
  const n = candidateNotice();
  return {
    org: process.env.ORG_NAME?.trim() || "Capital Careers",
    contact: process.env.PRIVACY_EMAIL?.trim() || null,
    storedIn: n.storedIn,
    ai: n.ai,
    aiOffshore: n.aiOffshore,
  };
}
