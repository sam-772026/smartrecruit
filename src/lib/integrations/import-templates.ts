/**
 * Templates the RTO downloads from the import page to see which columns to export. Each has the
 * header row and two example rows. Column names don't have to match exactly: the import recognises
 * common variations and lets the person pick any column by hand.
 */
export const IMPORT_TEMPLATES = {
  "vettrak-results": {
    filename: "carematch-template-vettrak-results.csv",
    title: "Student results (one row per unit)",
    csv: `Student ID,First name,Last name,Date of birth,Email,Mobile,Suburb,Course code,Unit code,Outcome,Completion date,Placement hours
S0001,Example,Student,15/03/2001,example.student@example.com,0400 000 001,Parramatta,CHC33021,CHCCCS031,20,14/11/2026,120
S0001,Example,Student,15/03/2001,example.student@example.com,0400 000 001,Parramatta,CHC33021,HLTAID011,20,20/11/2026,120
`,
  },
  "student-list": {
    filename: "carematch-template-student-list.csv",
    title: "Student list (one row per student)",
    csv: `Student ID,First name,Last name,Date of birth,Email,Mobile,Suburb,Course code,Units completed,Placement hours
S0001,Example,Student,15/03/2001,example.student@example.com,0400 000 001,Parramatta,CHC33021,CHCCCS031;CHCCCS038;HLTAID011,120
S0002,Sample,Learner,02/09/1998,sample.learner@example.com,0400 000 002,Blacktown,CHC43015,CHCCCS031,0
`,
  },
  checks: {
    filename: "carematch-template-check-records.csv",
    title: "Check records (one row per check)",
    csv: `Student ID,Email,Student name,Check,Reference,Issue date,Expiry date
S0001,example.student@example.com,Example Student,NDIS Worker Screening,1-AB12345,14/10/2026,14/10/2031
S0001,example.student@example.com,Example Student,First aid (HLTAID011),SOA-00001,20/11/2026,20/11/2029
S0001,example.student@example.com,Example Student,CPR (HLTAID009),SOA-00002,20/11/2026,20/11/2027
S0001,example.student@example.com,Example Student,Manual handling,,05/11/2026,
S0001,example.student@example.com,Example Student,Influenza vaccination,,15/04/2026,15/04/2027
`,
  },
} as const;

export type ImportTemplateKind = keyof typeof IMPORT_TEMPLATES;

export const isTemplateKind = (k: string): k is ImportTemplateKind => Object.prototype.hasOwnProperty.call(IMPORT_TEMPLATES, k);
