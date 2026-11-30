/**
 * Demo data for the Western Sydney pilot. Dates are relative to today so the demo stays current.
 * All people and organisations are fictional.
 */
import { CREDENTIAL_LABELS } from "../src/lib/compliance";
import { PrismaClient, type CredentialType, type Role, type VisaType, type PipelineStage } from "@prisma/client";
import { sydneyAt } from "../src/lib/time";
import { stubProvider } from "../src/lib/ai/stub";
import { createHash } from "node:crypto";
import { runExpiryAlerts } from "../src/lib/alerts-job";
import { unitForSkill } from "../src/lib/badges";
import { openTask } from "../src/lib/review";
import { QUESTIONS, VIDEO_PROMPTS, SAMPLE_ANSWERS, SAMPLE_TRANSCRIPTS, interviewBand, interviewScore, reviewReason, type InterviewRole } from "../src/lib/ai/rubric";
import { seedHiring } from "./seed-hiring";


const db = new PrismaClient();
const now = new Date();
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
const at = (day: number, hour: number) => sydneyAt(now, day, hour);

type Cred = [CredentialType, "VERIFIED" | "PENDING" | "REJECTED", number | null]; // expires in N days, null = no expiry

const fullCreds = (extra: Cred[] = []): Cred[] => [
  ["NDIS_SCREENING", "VERIFIED", 1500],
  ["POLICE_CHECK", "VERIFIED", 900],
  ["FIRST_AID", "VERIFIED", 700],
  ["CPR", "VERIFIED", 250],
  ["CODE_OF_CONDUCT", "VERIFIED", null],
  ...extra,
];

interface Seed {
  key: string;
  name: string;
  suburb: string;
  lat: number;
  lng: number;
  stage: PipelineStage;
  visa?: VisaType;
  roles: Role[];
  units: string[];
  placement: number;
  languages?: string[];
  culture?: string[];
  interview: boolean;
  video: boolean;
  gradDaysAgo?: number;
  creds: Cred[];
  badges?: [string, string, string][]; // skill, label, trainer
  cohort: "cert3" | "cert4";
}

const CERT3_UNITS = ["CHCCCS031", "CHCCCS038", "CHCCOM005", "CHCDIV001", "HLTINF006", "HLTWHS002"];

const workers: Seed[] = [
  {
    key: "nikos", name: "Nikos Papadopoulos", suburb: "Parramatta", lat: -33.817, lng: 151.004, stage: "ACTIVE", roles: ["PERSONAL_CARE", "DISABILITY_SUPPORT"],
    units: [...CERT3_UNITS, "CHCAGE011", "CHCPAL003"], placement: 120, languages: ["English", "Greek"], culture: ["greek-orthodox"], interview: true, video: true, gradDaysAgo: 60,
    creds: fullCreds(), badges: [["dementia-care", "Dementia care", "J. Nguyen"], ["hoist", "Manual handling with hoist", "R. Patel"]], cohort: "cert3",
  },
  {
    key: "priya", name: "Priya Sharma", suburb: "Harris Park", lat: -33.822, lng: 151.008, stage: "ACTIVE", visa: "STUDENT", roles: ["PERSONAL_CARE"],
    units: [...CERT3_UNITS, "CHCAGE011"], placement: 120, languages: ["English", "Hindi", "Punjabi"], interview: true, video: true, gradDaysAgo: 30,
    creds: fullCreds([["VISA_WORK_RIGHTS", "VERIFIED", 400]]), badges: [["dementia-care", "Dementia care", "J. Nguyen"]], cohort: "cert3",
  },
  {
    key: "amara", name: "Amara Okafor", suburb: "Blacktown", lat: -33.771, lng: 150.906, stage: "ACTIVE", roles: ["PERSONAL_CARE", "DISABILITY_SUPPORT"],
    units: [...CERT3_UNITS, "CHCDIS011", "HLTHPS006"], placement: 120, languages: ["English", "Igbo"], interview: true, video: true, gradDaysAgo: 150,
    creds: [["NDIS_SCREENING", "VERIFIED", 1400], ["POLICE_CHECK", "VERIFIED", 800], ["FIRST_AID", "VERIFIED", 500], ["CPR", "VERIFIED", 9], ["CODE_OF_CONDUCT", "VERIFIED", null]],
    badges: [["behaviour-support", "Positive behaviour support", "S. Walker"], ["medication-assist", "Medication assistance", "R. Patel"]], cohort: "cert3",
  },
  {
    key: "linh", name: "Linh Tran", suburb: "Cabramatta", lat: -33.894, lng: 150.937, stage: "JOB_READY", roles: ["PERSONAL_CARE", "DISABILITY_SUPPORT"],
    units: [...CERT3_UNITS, "CHCAGE011"], placement: 120, languages: ["English", "Vietnamese"], interview: true, video: false, gradDaysAgo: 10,
    creds: [["NDIS_SCREENING", "PENDING", null], ["POLICE_CHECK", "VERIFIED", 1000], ["FIRST_AID", "VERIFIED", 1000], ["CPR", "VERIFIED", 350], ["CODE_OF_CONDUCT", "VERIFIED", null]], cohort: "cert3",
  },
  {
    key: "fatima", name: "Fatima Haddad", suburb: "Granville", lat: -33.833, lng: 151.012, stage: "ACTIVE", roles: ["PERSONAL_CARE", "DISABILITY_SUPPORT"],
    units: [...CERT3_UNITS, "CHCPAL003"], placement: 120, languages: ["English", "Arabic"], culture: ["halal"], interview: true, video: true, gradDaysAgo: 20,
    creds: fullCreds([["WWCC", "VERIFIED", 1700]]), badges: [["palliative-care", "Palliative care", "J. Nguyen"]], cohort: "cert3",
  },
  {
    key: "daniel", name: "Daniel Reyes", suburb: "Penrith", lat: -33.751, lng: 150.694, stage: "ACTIVE", roles: ["DISABILITY_SUPPORT"],
    units: [...CERT3_UNITS, "CHCDIS011", "CHCDIV002"], placement: 120, languages: ["English", "Tagalog"], interview: true, video: true, gradDaysAgo: 200,
    creds: fullCreds([["WWCC", "VERIFIED", 1200]]), badges: [["high-intensity", "High intensity NDIS supports", "S. Walker"], ["peg-feeding", "PEG feeding", "S. Walker"]], cohort: "cert4",
  },
  {
    key: "tom", name: "Tom Wilson", suburb: "Westmead", lat: -33.807, lng: 150.987, stage: "ACTIVE", roles: ["PERSONAL_CARE"],
    units: CERT3_UNITS, placement: 120, languages: ["English"], interview: true, video: true, gradDaysAgo: 90,
    creds: [["POLICE_CHECK", "VERIFIED", 700], ["FIRST_AID", "VERIFIED", 45], ["CPR", "VERIFIED", 200], ["CODE_OF_CONDUCT", "VERIFIED", null]], cohort: "cert3",
  },
  {
    key: "mei", name: "Mei Chen", suburb: "Auburn", lat: -33.849, lng: 151.033, stage: "JOB_READY", visa: "STUDENT", roles: ["PERSONAL_CARE", "DISABILITY_SUPPORT"],
    units: [...CERT3_UNITS, "HLTHPS006"], placement: 120, languages: ["English", "Mandarin", "Cantonese"], culture: ["chinese-customs"], interview: false, video: false, gradDaysAgo: 5,
    creds: fullCreds([["VISA_WORK_RIGHTS", "PENDING", null]]), cohort: "cert3",
  },
  {
    key: "aisha", name: "Aisha Rahman", suburb: "Lakemba", lat: -33.92, lng: 151.075, stage: "EMPLOYED", roles: ["PERSONAL_CARE", "DISABILITY_SUPPORT"],
    units: [...CERT3_UNITS, "CHCAGE011"], placement: 120, languages: ["English", "Bengali", "Arabic"], culture: ["halal", "south-asian"], interview: true, video: true, gradDaysAgo: 300,
    creds: fullCreds(), cohort: "cert3",
  },
  {
    key: "josh", name: "Josh Taylor", suburb: "Rooty Hill", lat: -33.769, lng: 150.844, stage: "PLACEMENT", roles: [],
    units: CERT3_UNITS.slice(0, 4), placement: 64, languages: ["English"], interview: false, video: false,
    creds: [["FIRST_AID", "VERIFIED", 1000], ["CPR", "VERIFIED", 330]], cohort: "cert3",
  },
  {
    key: "grace", name: "Grace Kim", suburb: "Merrylands", lat: -33.836, lng: 150.99, stage: "PLACEMENT", roles: [],
    units: CERT3_UNITS.slice(0, 5), placement: 96, languages: ["English", "Korean"], interview: false, video: false,
    creds: [["POLICE_CHECK", "VERIFIED", 1000], ["FIRST_AID", "VERIFIED", 1000], ["CPR", "VERIFIED", 330]], cohort: "cert3",
  },
  {
    key: "sione", name: "Sione Taufa", suburb: "Mount Druitt", lat: -33.768, lng: 150.82, stage: "ENROLLED", roles: [],
    units: [], placement: 0, languages: ["English", "Tongan"], culture: ["pacific-islander"], interview: false, video: false, creds: [], cohort: "cert4",
  },
  {
    key: "ruby", name: "Ruby Singh", suburb: "Seven Hills", lat: -33.774, lng: 150.937, stage: "ENROLLED", visa: "STUDENT", roles: [],
    units: CERT3_UNITS.slice(0, 2), placement: 0, languages: ["English", "Punjabi"], interview: false, video: false, creds: [["FIRST_AID", "VERIFIED", 1000]], cohort: "cert3",
  },
];

const COURSES = [
  { title: "CPR refresher", kind: "REFRESHER", unitCode: "HLTAID009", credentialType: "CPR", priceCents: 6500, durationLabel: "3 hours on campus", description: "Annual CPR update. Renews the CPR record in your wallet when you attend." },
  { title: "First aid refresher", kind: "REFRESHER", unitCode: "HLTAID011", credentialType: "FIRST_AID", priceCents: 16000, durationLabel: "1 day on campus", description: "Provide first aid, renewed every 3 years. Includes CPR." },
  { title: "Manual handling and hoist refresher", kind: "REFRESHER", skill: "hoist", priceCents: 4500, durationLabel: "2 hours on campus", description: "Safe transfers, hoists and slide sheets, practised on our equipment." },
  { title: "Infection prevention and control", kind: "REFRESHER", priceCents: 3500, durationLabel: "1 hour online", description: "Hand hygiene, PPE and outbreak basics for aged care and disability settings." },
  { title: "Dementia care essentials", kind: "CPD", skill: "dementia-care", priceCents: 2900, durationLabel: "90 min online", description: "Communication, distress and routines for people living with dementia." },
  { title: "Palliative care basics", kind: "CPD", skill: "palliative-care", priceCents: 2900, durationLabel: "90 min online", description: "Comfort care, family support and what to report at end of life." },
  { title: "Medication assistance", kind: "CPD", skill: "medication-assist", priceCents: 2900, durationLabel: "2 hours online", description: "Prompting and assisting with medication within a support worker's scope." },
  { title: "Positive behaviour support", kind: "CPD", skill: "behaviour-support", priceCents: 2900, durationLabel: "2 hours online", description: "Following a behaviour support plan and avoiding restrictive practices." },
  { title: "PEG feeding", kind: "CPD", skill: "peg-feeding", priceCents: 2900, durationLabel: "1 hour online, plus a sign-off", description: "Feeding and care of a PEG tube. A trainer signs off your practical before you get the badge." },
  { title: "Cultural safety in care", kind: "CPD", priceCents: 2900, durationLabel: "1 hour online", description: "Working respectfully with First Nations clients and people from diverse backgrounds." },
  { title: "Provide support to people living with dementia", kind: "ACCREDITED", unitCode: "CHCAGE011", skill: "dementia-care", priceCents: 39000, durationLabel: "6 weeks part time", description: "Nationally recognised unit. Counts towards trainer badges and shift matching." },
  { title: "Provide support to people with palliative care needs", kind: "ACCREDITED", unitCode: "CHCPAL003", skill: "palliative-care", priceCents: 39000, durationLabel: "6 weeks part time", description: "Nationally recognised unit for palliative and end of life care." },
  { title: "Assist clients with medication", kind: "ACCREDITED", unitCode: "HLTHPS006", skill: "medication-assist", priceCents: 42000, durationLabel: "8 weeks part time", description: "Nationally recognised unit, often asked for by aged care facilities." },
] as const;

async function main() {
  await db.auditEvent.deleteMany();
  await db.courseEnrolment.deleteMany();
  await db.course.deleteMany();
  await db.upskillSettings.deleteMany();
  await db.reviewTask.deleteMany();
  await db.notification.deleteMany();
  await db.refresherBooking.deleteMany();
  await db.refresherSession.deleteMany();
  await db.placementReference.deleteMany();
  await db.interview.deleteMany();
  await db.videoIntro.deleteMany();
  await db.booking.deleteMany();
  await db.favourite.deleteMany();
  await db.shift.deleteMany();
  await db.facility.deleteMany();
  await db.badge.deleteMany();
  await db.credential.deleteMany();
  await db.worker.deleteMany();
  await db.cohort.deleteMany();

  const cert3 = await db.cohort.create({
    data: { course: "CHC33021 Certificate III in Individual Support", intake: "2026 T2", breakStart: at(20, 0), breakEnd: at(62, 0) },
  });
  const cert4 = await db.cohort.create({ data: { course: "CHC43121 Certificate IV in Disability Support", intake: "2026 T1" } });

  const banksia = await db.facility.create({ data: { name: "Banksia Gardens Aged Care", setting: "AGED_CARE", suburb: "Parramatta", lat: -33.815, lng: 151.0, residentLanguages: ["Greek", "Arabic", "Italian"], culturalNeeds: ["greek-orthodox", "halal"] } });
  const riverside = await db.facility.create({ data: { name: "Riverside SIL Homes", setting: "NDIS", suburb: "Penrith", lat: -33.75, lng: 150.69, residentLanguages: ["Samoan", "Tongan"], culturalNeeds: ["pacific-islander", "first-nations"] } });
  const westmead = await db.facility.create({ data: { name: "Westmead Community Care", setting: "COMMUNITY", suburb: "Westmead", lat: -33.806, lng: 150.988, residentLanguages: ["Vietnamese", "Mandarin", "Cantonese"], culturalNeeds: ["chinese-customs"] } });

  const ids: Record<string, string> = {};
  for (const w of workers) {
    const created = await db.worker.create({
      data: {
        name: w.name,
        email: `${w.key}@example.com`,
        phone: "0400 000 000",
        studentId: `S${(1000 + workers.indexOf(w)).toString()}`,
        cohortId: w.cohort === "cert3" ? cert3.id : cert4.id,
        stage: w.stage,
        suburb: w.suburb,
        lat: w.lat,
        lng: w.lng,
        visaType: w.visa ?? "CITIZEN",
        qualifiedRoles: w.roles,
        unitsCompleted: w.units,
        placementHours: w.placement,
        languages: w.languages ?? [],
        culturalKnowledge: w.culture ?? [],
        interviewDone: w.interview,
        videoIntroDone: w.video,
        graduatedAt: w.gradDaysAgo != null ? days(-w.gradDaysAgo) : null,
        credentials: {
          create: w.creds.map(([type, status, exp]) => ({
            type,
            status,
            number: status === "VERIFIED" ? `${type.slice(0, 3)}-${Math.floor(100000 + Math.random() * 899999)}` : null,
            state: type === "WWCC" ? "NSW" : null,
            issuedAt: days(-200),
            expiresAt: exp == null ? null : days(exp),
            verifiedBy: status === "VERIFIED" ? (type === "FIRST_AID" || type === "CPR" ? "RTO record" : "Ops: K. Morgan") : null,
          })),
        },
        badges: { create: (w.badges ?? []).map(([skill, label, trainerName]) => ({
          skill, label, trainerName, verifiedAt: days(-90), unitCode: unitForSkill(skill),
          evidence: "Observed in a practical assessment in the simulation lab, then confirmed on placement.",
        })) },
      },
    });
    ids[w.key] = created.id;

    const role: InterviewRole = w.roles.includes("PERSONAL_CARE") ? "PERSONAL_CARE" : "DISABILITY_SUPPORT";
    if (w.interview) {
      const qs = QUESTIONS[role];
      const answers = qs.map((q) => ({ questionId: q.id, answer: SAMPLE_ANSWERS[q.id] }));
      const result = await stubProvider.scoreInterview(role, qs.map((q) => ({ question: q, answer: SAMPLE_ANSWERS[q.id] })));
      const iv = await db.interview.create({
        data: {
          workerId: created.id, role, status: "COMPLETED", answers, result, score: interviewScore(result), band: interviewBand(result),
          reviewReason: reviewReason(result, created.id), provider: "sample data", completedAt: days(-30),
        },
      });
      if (iv.reviewReason) await openTask(db, "INTERVIEW", iv.id, created.id, iv.reviewReason, at(-1, 9));
    }
    if (w.video) {
      const prompt = VIDEO_PROMPTS[workers.indexOf(w) % VIDEO_PROMPTS.length];
      const transcript = SAMPLE_TRANSCRIPTS[prompt.key];
      const result = await stubProvider.scoreVideoTranscript(prompt.text, transcript);
      await db.videoIntro.create({
        data: {
          workerId: created.id, promptKey: prompt.key, promptText: prompt.text, transcript, result, status: "SCORED",
          provider: "sample data", consentAt: days(-30), durationSec: 85, deleteAfter: days(335),
        },
      });
    }
  }

  await db.favourite.createMany({ data: [{ facilityId: banksia.id, workerId: ids.nikos }, { facilityId: riverside.id, workerId: ids.daniel }] });

  // Past shifts (history, familiarity, visa hours).
  const past = async (facilityId: string, setting: "AGED_CARE" | "NDIS" | "COMMUNITY", role: Role, day: number, h1: number, h2: number, worker: string) => {
    await db.shift.create({
      data: {
        facilityId, setting, role, startsAt: at(day, h1), endsAt: at(day, h2), hourlyRate: 38.5, status: "BOOKED", createdAt: at(day - 4, 9),
        bookings: { create: { workerId: ids[worker], status: "ACCEPTED", matchScore: 80, reasons: ["Seeded history"], respondedAt: at(day - 2, 10) } },
      },
    });
  };
  await past(banksia.id, "AGED_CARE", "PERSONAL_CARE", -6, 7, 15, "nikos");
  await past(banksia.id, "AGED_CARE", "PERSONAL_CARE", -3, 7, 15, "nikos");
  await past(riverside.id, "NDIS", "DISABILITY_SUPPORT", -4, 14, 22, "daniel");
  await past(banksia.id, "AGED_CARE", "PERSONAL_CARE", -2, 15, 23, "amara");
  // Priya has 40 hours in the current window, so an 8 hour shift fits but a 10 hour one does not.
  for (const d of [-5, -4, -3, -2, -1]) await past(banksia.id, "AGED_CARE", "PERSONAL_CARE", d, 7, 15, "priya");

  // Open shifts.
  const open = [
    { f: banksia, role: "PERSONAL_CARE" as Role, day: 1, h1: 7, h2: 15, skills: ["dementia-care"], language: "Greek", notes: "Memory support unit, Wattle wing" },
    { f: banksia, role: "PERSONAL_CARE" as Role, day: 2, h1: 13, h2: 23, skills: ["hoist", "palliative-care"], language: null, notes: "Double shift cover, 10 hours" },
    { f: banksia, role: "PERSONAL_CARE" as Role, day: 3, h1: 6, h2: 14, skills: [], language: "Arabic", notes: null },
    { f: riverside, role: "DISABILITY_SUPPORT" as Role, day: 1, h1: 15, h2: 23, skills: ["high-intensity", "peg-feeding"], language: null, notes: "Two participants, house in Jamisontown", children: false },
    { f: riverside, role: "DISABILITY_SUPPORT" as Role, day: 4, h1: 9, h2: 17, skills: ["behaviour-support"], language: null, notes: "Respite house, participant aged 15", children: true },
    { f: westmead, role: "PERSONAL_CARE" as Role, day: 2, h1: 8, h2: 14, skills: ["medication-assist"], language: "Vietnamese", notes: "Home visits in the Westmead area" },
  ];
  for (const s of open) {
    await db.shift.create({
      data: {
        facilityId: s.f.id, setting: s.f.setting, role: s.role, startsAt: at(s.day, s.h1), endsAt: at(s.day, s.h2), skills: s.skills,
        language: s.language, notes: s.notes, involvesChildren: s.children ?? false, hourlyRate: s.role === "DISABILITY_SUPPORT" ? 41.2 : 38.5,
      },
    });
  }

  // Placement references.
  const hash = (t: string) => createHash("sha256").update(t).digest("hex");
  const ref = (worker: string, f: { id: string; name: string } | null, facilityName: string, supervisor: string, extra: object) =>
    db.placementReference.create({
      data: {
        workerId: ids[worker], facilityId: f?.id ?? null, facilityName: f?.name ?? facilityName, supervisorName: supervisor,
        supervisorEmail: `${supervisor.split(" ")[0].toLowerCase()}@example.org`, placementHours: 120, tokenHash: hash(`seed-${worker}`),
        requestedBy: "rto:demo", shareConsentAt: days(-25), linkIssuedAt: days(-25), expiresAt: days(-4), ...extra,
      },
    });
  await ref("linh", banksia, "", "Helen Markou", {
    status: "SUBMITTED", supervisorRole: "Clinical nurse educator", reliability: 4, careQuality: 4, teamwork: 3, communication: 4, wouldRehire: "YES",
    comment: "Linh was calm and kind with residents in the memory support unit and always asked when unsure. We'd be glad to have her back.", submittedAt: days(-20),
  });
  await ref("fatima", null, "Wattle Grove Nursing Home", "Peter Lowe", {
    status: "SUBMITTED", supervisorRole: "Care manager", reliability: 4, careQuality: 4, teamwork: 4, communication: 3, wouldRehire: "YES",
    comment: "Reliable and thoughtful. Families often mentioned how gentle she was during palliative care.", submittedAt: days(-60),
  });
  // Grace is on placement now; her request is still open. Link for local testing: /reference/seed-grace
  await db.placementReference.create({
    data: {
      workerId: ids.grace, facilityId: banksia.id, facilityName: banksia.name, supervisorName: "Helen Markou", supervisorEmail: "helen@example.org",
      placementHours: 96, tokenHash: hash("seed-grace"), requestedBy: "rto:demo", shareConsentAt: days(-1), linkIssuedAt: days(-1), expiresAt: days(20),
    },
  });

  // Josh asked for a reference from the app; RTO staff still need to issue the supervisor's link.
  await db.placementReference.create({
    data: {
      workerId: ids.josh, facilityName: "Rooty Hill Lodge", supervisorName: "Maria Santos", supervisorEmail: "maria@example.org",
      placementHours: 64, requestedBy: `worker:${ids.josh}`, shareConsentAt: days(-2),
    },
  });

  // Refresher courses at the campus.
  const campus = "Parramatta campus, Level 2, 10 Smith St";
  for (const [type, day] of [["CPR", 5], ["CPR", 12], ["CPR", 26], ["FIRST_AID", 8], ["FIRST_AID", 22]] as const) {
    await db.refresherSession.create({
      data: { credentialType: type, startsAt: at(day, type === "CPR" ? 9 : 8), endsAt: at(day, type === "CPR" ? 13 : 16), location: campus, capacity: 12 },
    });
  }

  // Course catalogue: free for active workers by tier (see src/lib/upskill.ts), otherwise full price.
  await db.upskillSettings.create({ data: { id: "default" } });
  for (const c of COURSES) await db.course.create({ data: c });
  const dementiaUnit = await db.course.findFirstOrThrow({ where: { unitCode: "CHCAGE011" } });
  await db.courseEnrolment.create({ data: { courseId: dementiaUnit.id, workerId: ids.priya, status: "REQUESTED", priceCents: 39000, tier: 2, createdAt: days(-1) } });

  // Checks waiting for ops. Created at different times so the queue shows on-time, due-soon and overdue.
  const pending = await db.credential.findMany({ where: { status: "PENDING" } });
  const ages = [30, 20, 3];
  for (const [i, c] of pending.entries()) {
    const when = new Date(now.getTime() - ages[i % ages.length] * 3_600_000);
    await db.credential.update({ where: { id: c.id }, data: { addedBy: "worker", createdAt: when } });
    await openTask(db, "CREDENTIAL", c.id, c.workerId, `New ${CREDENTIAL_LABELS[c.type]} to verify`, when);
  }

  const sentAlerts = await runExpiryAlerts(db, now);
  await seedHiring(db, now);

  console.log(`Seeded ${workers.length} workers, 3 facilities, ${open.length} open shifts, ${sentAlerts} expiry alerts.`);
}

main().finally(() => db.$disconnect());
