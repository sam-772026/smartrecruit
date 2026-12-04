import { describe, expect, it } from "vitest";
import { PRIVACY_VERSION, candidateSummary, needsPrivacyConsent, noticeVersion, privacyNotice, workerSummary, type PrivacyFacts } from "./privacy";

const base: PrivacyFacts = { org: "Capital Careers", contact: "privacy@example.edu.au", storedIn: "Australia", ai: false, aiOffshore: false };
const all = (f: PrivacyFacts) => [...workerSummary(f), ...candidateSummary(f, 180), ...privacyNotice(f).flatMap((s) => [s.heading, ...(s.paras ?? []), ...(s.points ?? [])])].join("\n");

describe("privacy consent", () => {
  it("asks until the current version is agreed", () => {
    expect(needsPrivacyConsent({ privacyConsentAt: null, privacyConsentVersion: null }, base)).toBe(true);
    expect(needsPrivacyConsent({ privacyConsentAt: new Date(), privacyConsentVersion: PRIVACY_VERSION }, base)).toBe(false);
    expect(needsPrivacyConsent({ privacyConsentAt: new Date(), privacyConsentVersion: "2020-01-01" }, base)).toBe(true);
  });

  it("asks again when AI scoring is switched on", () => {
    const agreed = { privacyConsentAt: new Date(), privacyConsentVersion: noticeVersion(base) };
    expect(needsPrivacyConsent(agreed, { ai: true })).toBe(true);
  });
});

describe("privacy notice wording", () => {
  it("covers what the Australian Privacy Principles expect a collection notice to say", () => {
    const text = all(base);
    for (const must of [/Capital Careers/, /privacy@example\.edu\.au/, /video/i, /vaccination/i, /NDIS/, /first aid/i, /manual handling/i, /ID/, /Who can see it/, /stored/i, /overseas/i, /correct/i, /complain/i, /oaic\.gov\.au/, /withdraw/i, /180 days/]) {
      expect(text, String(must)).toMatch(must);
    }
  });

  it("says answers are scored automatically and a person makes the decision", () => {
    for (const f of [base, { ...base, ai: true }]) {
      for (const lines of [workerSummary(f), candidateSummary(f, 180)]) {
        const t = lines.join(" ");
        expect(t).toMatch(/scored automatically/);
        expect(t).toMatch(/a person makes (every|the final) decision/i);
      }
    }
    expect(workerSummary(base).join(" ")).toMatch(/key words/);
    expect(candidateSummary(base, 180).join(" ")).toMatch(/key word matching/);
    expect(workerSummary({ ...base, ai: true }).join(" ")).toMatch(/AI tool/);
  });

  it("only mentions sending data overseas when it happens", () => {
    expect(all(base)).not.toMatch(/Anthropic/);
    expect(all({ ...base, ai: true, aiOffshore: true })).toMatch(/Anthropic, which may process it outside Australia/);
  });

  it("falls back to the campus when no privacy email is set", () => {
    expect(all({ ...base, contact: null })).toMatch(/ask at your campus reception/);
  });
});
