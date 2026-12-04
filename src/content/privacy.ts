/**
 * The privacy notice that students, graduates and job candidates read and agree to before they
 * start, written to line up with the Australian Privacy Principles (APP 1, 3, 5, 6, 8, 11, 12 and
 * 13). Plain English on purpose: it is read on a phone by someone who has just enrolled.
 *
 * A few facts depend on how the server is set up (whether AI scoring is on, where data is kept),
 * so the text is built from `PrivacyFacts`. When the wording changes in a way people should agree
 * to again, bump PRIVACY_VERSION: everyone is asked again the next time they open the app.
 *
 * This still needs a check by whoever handles the RTO's legal and privacy obligations.
 */

/** The date this wording was last changed in a way people must agree to again (Sydney date). */
export const PRIVACY_VERSION = "2026-12-04";

export type PrivacyFacts = {
  /** The organisation that runs CareMatch and is responsible for the information. */
  org: string;
  /** Where to send privacy questions and requests. Null shows "ask at your campus". */
  contact: string | null;
  /** Where the server and its backups are, e.g. "Australia". */
  storedIn: string;
  /** True when an AI model scores answers; false while answers are matched against key words. */
  ai: boolean;
  /** True when answer text goes to an AI provider that may process it outside Australia. */
  aiOffshore: boolean;
};

/**
 * The version a person agrees to. Switching AI scoring on changes how answers are assessed, so it
 * counts as a new version and everyone is asked again.
 */
export function noticeVersion(f: Pick<PrivacyFacts, "ai">): string {
  return f.ai ? `${PRIVACY_VERSION}+ai` : PRIVACY_VERSION;
}

/** True when this person has not yet agreed to the current version of the notice. */
export function needsPrivacyConsent(p: { privacyConsentAt: Date | null; privacyConsentVersion: string | null }, f: Pick<PrivacyFacts, "ai">): boolean {
  return !p.privacyConsentAt || p.privacyConsentVersion !== noticeVersion(f);
}

export const OAIC = { name: "Office of the Australian Information Commissioner", url: "https://www.oaic.gov.au", phone: "1300 363 992" };

function contactLine(f: PrivacyFacts) {
  return f.contact ? `email ${f.contact}` : "ask at your campus reception";
}

/** How answers are scored, in one sentence. Used on the consent screens and in the notice. */
export function scoringSentence(f: PrivacyFacts): string {
  return f.ai
    ? "Your interview answers (and the words of your video intro) are scored automatically by an AI tool, which reads only the text, never your face, voice, accent or appearance."
    : "Your interview answers (and the words of your video intro) are scored automatically by our system, which checks the words against an answer guide written by our staff. It looks for key words only, never your face, voice, accent or appearance. We plan to use an AI tool for this later, and we will ask you to agree again before we do.";
}

export const PERSON_DECIDES = "A score never decides anything on its own: a person reviews it, and a person makes every decision about shifts, bookings and jobs.";

/** The short version on the student sign-up screen. Each point links to the full notice. */
export function workerSummary(f: PrivacyFacts): string[] {
  return [
    `${f.org} runs CareMatch to get you ready for work and matched to shifts at aged care, NDIS and community care providers.`,
    "We collect your contact details, your course and unit results, your checks and health and safety records (such as NDIS worker screening, police check, first aid, CPR, manual handling and vaccinations), your visa work rights, your interview answers and your video intro.",
    "For ID and checks we record the number, expiry date and status. We don't keep copies of your documents in CareMatch.",
    "Who can see it: you, our RTO staff and the small team that confirms checks on official registers. Care providers see your name, skills, interview summary, video intro and whether your checks are current; a provider that books you also sees your check numbers and expiry dates.",
    scoringSentence(f),
    PERSON_DECIDES,
    `It is stored on our own server in ${f.storedIn}. ${f.aiOffshore ? "Only the text of your answers (not your name, email or video) is sent to our AI provider, Anthropic, which may process it outside Australia." : "We don't send your information overseas."} We never sell it or use it for advertising.`,
    `You can see or correct your information, delete your video, or withdraw your consent at any time: ${contactLine(f)}.`,
  ];
}

/** The short version on the candidate's interview link, before they start. */
export function candidateSummary(f: PrivacyFacts, retainDays: number): string[] {
  return [
    "We collect your name, email, mobile (if you give it), your answers and any video you choose to record.",
    f.ai
      ? "Your answers are scored automatically by an AI tool against the same checklist for every candidate. Only your words are assessed, never your face, voice, accent, appearance or manner."
      : "Your answers are scored automatically by our system, which checks the words against the same answer guide for every candidate (key word matching). Only your words are assessed, never your face, voice, accent, appearance or manner. We may use an AI tool for this later, and this notice will say so before you start.",
    "Our hiring team reads your answers, and a person makes every decision about who goes to the next round. A score never decides on its own.",
    f.aiOffshore
      ? "To score them, the text of your answers (not your name, email or any video) is sent to our AI provider, Anthropic, which may process it outside Australia."
      : "Your answers are not sent overseas.",
    `Your answers are stored on our own server in ${f.storedIn}, seen only by our hiring team, and deleted ${retainDays} days after you submit. You can withdraw and delete them at any time before you submit, or ask us after.`,
  ];
}

export type NoticeSection = { heading: string; paras?: string[]; points?: string[] };

/** The full notice, shown at /privacy. */
export function privacyNotice(f: PrivacyFacts): NoticeSection[] {
  return [
    {
      heading: "Who we are",
      paras: [
        `CareMatch is run by ${f.org}, a registered training organisation. We are responsible for the personal information in CareMatch and we handle it in line with the Australian Privacy Principles in the Privacy Act 1988.`,
        `Questions, requests or complaints about privacy: ${contactLine(f)}.`,
      ],
    },
    {
      heading: "What we collect",
      points: [
        "Contact details: name, email, phone and home suburb (used to work out travel distance to shifts).",
        "Your student record from our student management system: student number, course, unit results and placement hours.",
        "Checks and health and safety records: NDIS worker screening, police check, Working with Children Check, AHPRA registration, first aid, CPR, manual handling and other skill sign-offs, the Code of Conduct, and vaccinations. Vaccination and some screening details are sensitive (health) information, so we only collect them with your consent.",
        "ID and visa: for each check and your visa we record the number, expiry date, status and any work conditions. We don't keep copies of ID documents in CareMatch; any copies you give the RTO stay in the RTO's own records.",
        "Interview answers and your video intro, including the recording and its written transcript.",
        "Shifts you are offered, accept or decline, placement references from your supervisor, and the languages or cultural knowledge you choose to tell us about (optional).",
        "Job candidates for roles at our RTO: name, email, interview answers and any recordings you choose to make.",
      ],
    },
    {
      heading: "Why we collect it",
      points: [
        "To check you are safe, qualified and allowed to work each shift. The rules are checked again at the moment a shift is booked.",
        "To match you to shifts you can take and tell you when one opens nearby.",
        "To remind you before a check expires and book refresher training.",
        "To show partner care providers why you are a good fit for a shift.",
        "To report on how our graduates are doing (in reports, numbers are combined so no one is named).",
        "For job candidates: to assess your application fairly against the same questions as everyone else.",
        "We never sell your information or use it for advertising.",
      ],
    },
    {
      heading: "Automatic scoring, and a person decides",
      paras: [scoringSentence(f), PERSON_DECIDES, "Unsafe answers, borderline scores and a random sample of all results are always checked by a person. If you think a score is wrong, tell us and a person will look again."],
    },
    {
      heading: "Who can see it",
      points: [
        "You can see everything we hold about you in the app.",
        "Our RTO staff, who each sign in with their own account. Every time someone opens interview answers or watches a video, it is logged.",
        "Our review team, who confirm checks on official registers (for example the NDIS screening database or VEVO for visas).",
        "Partner care providers see your name, skills and skill sign-offs, interview summary, references and whether your checks are current. Only a provider that has booked you, or has an open shift you can take, can watch your video intro. A provider that books you also sees your check numbers and expiry dates, which they need for their own compliance.",
        "Your job application is seen only by our hiring team.",
        "We may also share information when the law requires it, for example with a regulator.",
      ],
    },
    {
      heading: "Where it is kept and how it is protected",
      paras: [
        `CareMatch runs on our own server in ${f.storedIn}, with nightly backups kept on the same terms. Staff sign in with their own accounts, and access to answers and videos is logged.`,
        f.aiOffshore
          ? "To score interview answers, the text of the answers (not names, emails or videos) is sent to our AI provider, Anthropic, which may process it outside Australia. Under its business terms, Anthropic does not use it to train its models."
          : "We don't send your information overseas.",
        "If we use an email service to send you alerts, it receives your email address and the alert.",
      ],
    },
    {
      heading: "How long we keep it",
      points: [
        "Student and worker information: while you use CareMatch. If you stop, ask us and we'll delete what the law doesn't require us to keep (as an RTO we must keep some training records).",
        "Your video intro: until you delete it, which you can do at any time in the app.",
        "Job applications: deleted automatically after the period shown on your interview link (180 days unless we tell you otherwise).",
      ],
    },
    {
      heading: "Your choices and rights",
      points: [
        "Using CareMatch is your choice. If you don't agree, you can still study with us; we just can't match you to shifts through CareMatch.",
        `You can ask to see or correct the information we hold, delete your video, or withdraw your consent at any time: ${contactLine(f)}. We'll reply within 30 days.`,
        "If you need this notice in another language or format, ask us.",
        `If you're not happy with how we handle a complaint, you can contact the ${OAIC.name} at ${OAIC.url.replace("https://", "")} or ${OAIC.phone}.`,
      ],
    },
  ];
}

/** The words next to the tick box, so the record shows exactly what was agreed to. */
export const WORKER_CONSENT_STATEMENT =
  "I have read the privacy notice. I agree to CareMatch collecting and using my information as it describes, including my checks and health records, my interview answers and my video intro, and to my answers being scored automatically with a person making the final decision.";

export const CANDIDATE_CONSENT_STATEMENT =
  "I have read how my answers will be used, including that they are scored automatically and a person makes the final decision, and I'm happy to continue.";
