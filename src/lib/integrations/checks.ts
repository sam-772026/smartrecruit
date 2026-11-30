/**
 * How each credential is checked. Phase 1 runs every check as a guided manual step in the ops
 * queue: the reviewer looks the worker up on the official register and records what they saw.
 * Each check sits behind a Verifier so an API can replace the manual step without changing callers.
 */
import type { CredentialType } from "../compliance";

export interface CheckRule {
  /** What the worker types. */
  numberLabel: string;
  numberHint: string;
  numberPattern: RegExp | null;
  needsExpiry: boolean;
  /** Typical validity, used to sanity-check the expiry a worker enters. */
  maxYears: number | null;
  /** Where ops checks it. */
  register: { name: string; url: string } | null;
  steps: string[];
  /** The automated route, once the pilot is ready for it. */
  apiPath: string;
}

export const CHECK_RULES: Record<CredentialType, CheckRule> = {
  NDIS_SCREENING: {
    numberLabel: "NDIS Worker Screening ID", numberHint: "From your clearance letter or email", numberPattern: /^[A-Z0-9-]{6,20}$/i,
    needsExpiry: true, maxYears: 5,
    register: { name: "NDIS Worker Screening Database (employer portal)", url: "https://www.ndiscommission.gov.au/workers/worker-screening" },
    steps: ["Search the worker by ID, name and date of birth", "Status must be Cleared, not Interim or Excluded", "Link CareMatch as an employer if it isn't already", "Record the expiry date shown"],
    apiPath: "No public API. Stays a manual check; the database notifies linked employers if a clearance is revoked.",
  },
  POLICE_CHECK: {
    numberLabel: "Certificate number", numberHint: "From your National Police Check certificate", numberPattern: /^[A-Z0-9-]{5,20}$/i,
    needsExpiry: true, maxYears: 3,
    register: null,
    steps: ["Open the certificate the worker uploaded", "Check it was issued by an ACIC-accredited body and names this worker", "It must say No Disclosable Court Outcomes, or refer to the RTO for a risk assessment", "Record the issue date plus 3 years as expiry"],
    apiPath: "Order checks through an ACIC-accredited provider's API, which returns the result directly.",
  },
  WWCC: {
    numberLabel: "Working With Children Check number", numberHint: "NSW numbers look like WWC1234567E", numberPattern: /^WWC\d{7}[EV]$/i,
    needsExpiry: true, maxYears: 5,
    register: { name: "Office of the Children's Guardian employer verification (NSW)", url: "https://www.ocg.nsw.gov.au/working-children-check" },
    steps: ["Verify the number and surname online as an employer", "Status must be Cleared for paid work (ends in E, not V)", "Record the expiry date shown"],
    apiPath: "No public API in NSW. Stays a manual check; re-verify at each renewal.",
  },
  AHPRA: {
    numberLabel: "AHPRA registration number", numberHint: "Three letters and ten digits, e.g. NMW0001234567", numberPattern: /^[A-Z]{3}\d{10}$/i,
    needsExpiry: true, maxYears: 1,
    register: { name: "AHPRA Register of practitioners", url: "https://www.ahpra.gov.au/registration/registers-of-practitioners.aspx" },
    steps: ["Search the number on the public register", "Registration type must match the role (enrolled or registered nurse)", "Check there are no conditions or undertakings that rule out this work", "Record the expiry date (registration renews each year)"],
    apiPath: "AHPRA's Practitioner Information Exchange gives employers automated updates.",
  },
  VISA_WORK_RIGHTS: {
    numberLabel: "Visa grant number", numberHint: "13 digits, from your visa grant letter", numberPattern: /^\d{13}$/,
    needsExpiry: true, maxYears: 6,
    register: { name: "VEVO for employers", url: "https://immi.homeaffairs.gov.au/visas/already-have-a-visa/check-visa-details-and-conditions/overview" },
    steps: ["Check the worker's visa in VEVO with their consent", "Note work conditions; condition 8105 means the 48 hour fortnight cap applies", "Record the visa expiry date"],
    apiPath: "VEVO bulk checking for registered employers; a manual check until volume justifies it.",
  },
  FIRST_AID: {
    numberLabel: "Statement of attainment number", numberHint: "HLTAID011", numberPattern: null, needsExpiry: true, maxYears: 3, register: null,
    steps: ["If our RTO issued it, it comes in automatically from the student record", "Otherwise check the statement of attainment names HLTAID011 and the RTO is on training.gov.au"],
    apiPath: "Comes automatically from the student management system import.",
  },
  CPR: {
    numberLabel: "Statement of attainment number", numberHint: "HLTAID009", numberPattern: null, needsExpiry: true, maxYears: 1, register: null,
    steps: ["If our RTO issued it, it comes in automatically from the student record", "Otherwise check the statement names HLTAID009 and is less than 12 months old"],
    apiPath: "Comes automatically from the student management system import.",
  },
  FLU_VACCINE: {
    numberLabel: "Record reference", numberHint: "From your immunisation history statement", numberPattern: null, needsExpiry: true, maxYears: 1, register: null,
    steps: ["Check the Australian Immunisation Register statement shows this season's vaccine"],
    apiPath: "Manual. The worker shares their AIR statement from Medicare.",
  },
  CODE_OF_CONDUCT: {
    numberLabel: "Reference", numberHint: "", numberPattern: null, needsExpiry: false, maxYears: null, register: null,
    steps: ["Completed in the app's orientation module"],
    apiPath: "Recorded automatically when the worker finishes the module.",
  },
};

/** Credentials a worker can add themselves; first aid and CPR from our RTO arrive by import. */
export const WORKER_ADDABLE: CredentialType[] = ["NDIS_SCREENING", "POLICE_CHECK", "WWCC", "AHPRA", "VISA_WORK_RIGHTS", "FIRST_AID", "CPR", "FLU_VACCINE"];

export interface CheckInput {
  number: string;
  expiresAt: Date | null;
}

/** Lower-cases a label for use mid-sentence, keeping acronyms (NDIS, AHPRA) and proper names (Working With Children Check). */
const midSentence = (s: string) => (/^[A-Z]{2}|^\S+ [A-Z]/.test(s) ? s : s[0].toLowerCase() + s.slice(1));

/** Problems with what the worker or reviewer entered. */
export function validateCheck(type: CredentialType, input: CheckInput, now: Date): string[] {
  const rule = CHECK_RULES[type];
  const errors: string[] = [];
  const n = input.number.trim();
  if (!n) errors.push(`Enter the ${midSentence(rule.numberLabel)}.`);
  else if (rule.numberPattern && !rule.numberPattern.test(n)) errors.push(`That doesn't look like a ${midSentence(rule.numberLabel)}. ${rule.numberHint}.`);
  if (rule.needsExpiry) {
    if (!input.expiresAt || Number.isNaN(input.expiresAt.getTime())) errors.push("Enter the expiry date.");
    else if (input.expiresAt <= now) errors.push("That date has already passed. Renew it first, then add the new one.");
    else if (rule.maxYears && input.expiresAt.getTime() > now.getTime() + (rule.maxYears + 0.1) * 365.25 * 86_400_000) {
      errors.push(`That's more than ${rule.maxYears} year${rule.maxYears > 1 ? "s" : ""} away, which is longer than this check lasts. Check the date.`);
    }
  }
  return errors;
}

export const normaliseNumber = (n: string) => n.trim().toUpperCase().replace(/\s+/g, "");

export interface Verifier {
  mode: "manual" | "api";
  /** For "api" verifiers. Manual checks are recorded by a reviewer in the ops queue. */
  verify?: (input: CheckInput & { workerName: string }) => Promise<{ ok: boolean; expiresAt: Date | null; note: string }>;
}

/** Every check is manual in the pilot. Add API verifiers here as each one is contracted. */
export function getVerifier(_type: CredentialType): Verifier {
  return { mode: "manual" };
}
