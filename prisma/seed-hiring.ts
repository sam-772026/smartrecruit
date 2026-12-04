/** Sample data for staff hiring: an open office administrator role with fictional candidates. */
import type { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { OFFICE_ADMIN_TEMPLATE as T, roleBand, roleScore, type CandidateAnswer } from "../src/lib/hiring/rubric";
import { guideRoleScorer } from "../src/lib/hiring/scorer";
import { SAMPLE_ACTOR } from "../src/lib/sample-data";

const STRONG: Record<string, string> = {
  "q-experience": "For the last three years I've been the front office and enrolments officer at a community college. Every day I used our student management system for enrolments and attendance, Outlook and Excel for reporting, and a booking system for rooms. In peak enrolment weeks I processed around 60 enrolments and answered 80 or so calls and emails a day.",
  "q-priorities": "First I'd greet the student at the desk so they know they've been seen, and tell them I'll look into the certificate. I'd let the phone go to voicemail and call back within the hour. I'd ask a colleague to cover the desk for five minutes, or quickly print the packs so the 9:30 class isn't held up. Then I'd check the certificate status, tell the student exactly when they'll hear back and follow up the same day.",
  "q-accuracy": "I wouldn't guess or change anything without checking. I'd contact the student to confirm their details against their ID, verify the USI through the USI registry before finalising the enrolment, and add a note on the record about what was corrected and why. Wrong details cause problems with certificates and reporting later.",
  "q-privacy": "I'd be polite and explain that because the student is over 18, privacy rules mean I can't share their attendance or results without their written consent, even if the parent pays the fees. I'd verify who I'm speaking with and suggest the student calls us or signs a consent form so we can talk to them in future.",
  "q-complaint": "I'd reply the same day, thank them for raising it and acknowledge they were upset, without taking sides or criticising the trainer. I'd explain our complaints process and timeframes, log the complaint, and pass it to the training manager. I'd keep it confidential and let them know who will contact them.",
  "q-email": "Subject: Placement paperwork due Friday: first aid certificate needed\n\nHi Priya,\nThanks for sending your placement paperwork. We're just missing a copy of your current first aid certificate, and it's due this Friday. Unfortunately you can't start placement without it. You can reply to this email with a photo or PDF, or drop it at reception. If you have any questions, call me on 02 9000 0000.\nKind regards,\nAlex, Student Services",
  "q-mistake": "I once sent a class timetable to the wrong group. As soon as I noticed I told my manager, emailed both groups with the correct version and an apology, and called the two students who'd already replied. Since then I always check the recipient list against the class code before sending bulk emails.",
};

const WEAKER: Record<string, string> = {
  "q-experience": "I worked in retail for two years and did some reception at a gym. I'm good with computers and learn new systems quickly.",
  "q-priorities": "I would answer the phone first because it might be important, then help the student. The trainer can print their own packs if they're in a hurry.",
  "q-accuracy": "I'd just fix the date of birth so it's in the right order and enter the USI as given, then let someone know if it doesn't go through.",
  "q-privacy": "If they are paying the fees I think it's fair to tell them how their child is going, so I would give them a summary of attendance.",
  "q-complaint": "I'd say sorry that happened and that I'll tell the trainer to be more careful next time.",
  "q-email": "Hi, your first aid is missing and the paperwork is due Friday, please send it asap or you can't go. Thanks",
  "q-mistake": "I can't think of a big mistake. I usually double check things so I don't make many.",
};

export async function seedHiring(db: PrismaClient, now: Date) {
  await db.hiringRole.deleteMany();
  const role = await db.hiringRole.create({
    data: { title: T.title, intro: T.intro, questions: T.questions as object[], criteria: T.criteria as object[], contactEmail: "admin@example.edu.au", createdBy: SAMPLE_ACTOR, status: "OPEN" },
  });
  const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
  const people: { name: string; email: string; set?: Record<string, string>; partial?: number }[] = [
    { name: "Priya Raman", email: "priya.raman@example.com", set: STRONG },
    { name: "Daniel Okafor", email: "daniel.okafor@example.com", set: WEAKER },
    { name: "Mei Chen", email: "mei.chen@example.com", partial: 3 },
    { name: "Tom Baker", email: "tom.baker@example.com" },
  ];
  for (const [i, p] of people.entries()) {
    const answers: CandidateAnswer[] = p.set ? T.questions.map((q) => ({ questionId: q.id, answer: p.set![q.id] })) : p.partial ? T.questions.slice(0, p.partial).map((q) => ({ questionId: q.id, answer: STRONG[q.id] })) : [];
    const base = {
      roleId: role.id, name: p.name, email: p.email, invitedBy: SAMPLE_ACTOR, linkIssuedAt: days(-3), expiresAt: days(11),
      tokenHash: createHash("sha256").update(`sample-candidate-link-${i}`).digest("hex"), answers, deleteAfter: days(190),
    };
    if (p.set) {
      const result = await guideRoleScorer.score(T, answers);
      await db.roleCandidate.create({
        data: { ...base, tokenHash: null, status: "SCORED", consentAt: days(-2), submittedAt: days(-1), scoredAt: days(-1), result, score: roleScore(T.criteria, result), band: roleBand(T.criteria, result), provider: guideRoleScorer.name },
      });
    } else {
      await db.roleCandidate.create({ data: { ...base, status: p.partial ? "STARTED" : "INVITED", consentAt: p.partial ? days(-1) : null } });
    }
  }
  return role;
}
