/**
 * The starting course catalogue. Used by the demo seed (prisma/seed.ts) and by the production-safe
 * course seed (prisma/seed-courses.ts). Prices are full prices in cents.
 */
export const COURSES = [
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
