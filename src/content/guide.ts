/**
 * The RTO admin guide (/rto/guide): every module and feature in plain language, and a dated
 * "What's new" list.
 *
 * KEEP THIS UP TO DATE. Any change that adds, changes or removes something a person can see or
 * use must, in the same pull request:
 *   1. add an entry at the TOP of WHATS_NEW (newest first, date in Sydney time), and
 *   2. add or edit the feature under the right module in MODULES (or add a module).
 * Write for a non-technical RTO manager: what it is, who uses it, why it matters. No code names.
 * `src/content/guide.test.ts` checks the dates, the ids and that every link points at a real page.
 */

export type FeatureStatus = "live" | "standin" | "planned";

export const STATUS_LABEL: Record<FeatureStatus, string> = {
  live: "Live",
  standin: "Live, with a stand-in",
  planned: "Coming next",
};

export type Feature = {
  name: string;
  /** What it is and why it matters, in one or two plain sentences. */
  what: string;
  /** Where to find it, written the way a person would navigate there. */
  where?: string;
  /** A page in the RTO console. Only /rto pages: the other apps need their own sign-in. */
  href?: string;
  status: FeatureStatus;
  /** For "standin" and "planned": what is still to come. */
  note?: string;
};

export type Module = {
  id: string;
  name: string;
  /** Who uses it. */
  who: string;
  summary: string;
  features: Feature[];
};

export const MODULES: Module[] = [
  {
    id: "rto-console",
    name: "RTO console",
    who: "RTO staff (you)",
    summary: "Where the RTO sees every student's progress towards work, signs off skills, keeps records current and reports on outcomes.",
    features: [
      { name: "Overview", where: "RTO console › Overview", href: "/rto", status: "live", what: "Your home page. \"Needs attention\" lists students stuck on a Ready to work step. Below it are the two pilot targets (shift fill rate and graduates with a first shift), the cohort by stage, and a searchable table of every student's readiness." },
      { name: "Import records", where: "RTO console › Import records", href: "/rto/import", status: "live", what: "Bring students and unit results in from VETtrak (or any student system) as a CSV, including each student's date of birth so they can sign up themselves, and check records (first aid, CPR, NDIS screening, manual handling, vaccinations and so on) from your in-house system. Download a template to see which columns to export; your column names don't have to match, because you can pick each column yourself and your choice is remembered. Checks are matched to students by student ID, then email, then name. You always see a preview first, can download a list of rows that need fixing, and importing the same file again never makes duplicates or deletes anyone." },
      { name: "Student sign-ups", where: "RTO console › Sign-ups", href: "/rto/signups", status: "live", what: "Students sign up themselves. When their student ID and date of birth match your VETtrak import, they go straight in and their course and checks are already there. Anyone who doesn't match waits here with the reason (for example no record with that ID, or the date of birth doesn't match), and admins get an email. You link them to the right record, add them as a new student, or decline; they are emailed either way." },
      { name: "Facilities", where: "RTO console › Facilities", href: "/rto/facilities", status: "live", what: "Every care provider and who can sign in for it. Facilities that register themselves wait here until you approve them, and can't post shifts before that; admins get an email when one registers. You can also add a facility yourself and send its contact an invite link to choose a password, send anyone a new invite or password-reset link, and pause a facility's access." },
      { name: "Skill sign-offs (trainer badges)", where: "RTO console › Skill sign-offs", href: "/rto/badges", status: "live", what: "A trainer confirms a student can do a practical skill (for example manual handling with a hoist) and how they checked it. Facilities see these badges on shortlists, and they count more in matching than a completed unit alone. Withdrawing a badge takes effect straight away." },
      { name: "Placement references", where: "RTO console › References", href: "/rto/references", status: "standin", note: "For now you copy the link into your own email. Automatic emails come with the security and sign-in work.", what: "Ask a student's placement supervisor to rate them. Only RTO staff can create the supervisor's link, so a student can never fill in their own. Links work once and expire after 21 days. A \"would hire again\" reference helps the student on shortlists." },
      { name: "Renewals and alerts", where: "RTO console › Renewals and alerts", href: "/rto/refreshers", status: "live", what: "Shows credentials about to expire and the reminders sent (60, 30 and 7 days before, and on the day). Add CPR and first aid refresher sessions here; marking a student as attended renews the credential in their wallet automatically." },
      { name: "Courses and free training tiers", where: "RTO console › Courses", href: "/rto/courses", status: "live", what: "Your course catalogue and the rules for free training. Workers who complete shifts earn free refreshers, free CPD and a discount on accredited units. You set the thresholds and the discount; paid places are requests that your campus confirms after taking payment the usual way.", note: "Check any accredited-unit discount against the Standards for RTOs rules on inducements." },
      { name: "Outcomes report", where: "RTO console › Outcomes", href: "/rto/outcomes", status: "live", what: "How graduates are doing against the pilot targets: shift fill rate (target 70%) and graduates working within 30 days (target 50%), plus time to fill, days to first shift, repeat bookings and rehire rate, by cohort and per student. Download it as a spreadsheet." },
      { name: "Staff hiring (AI interview)", where: "RTO console › Staff hiring", href: "/rto/hiring", status: "standin", note: "Until an AI key is added on the server, answers are checked against your answer guide by matching key words, so read the answers before deciding. Candidates type a short version of spoken answers until automatic transcription is switched on.", what: "For the RTO's own job openings, such as an office administrator. You set the questions, a model answer and key points for each one, and a weighted scoring guide, then invite shortlisted candidates with a private link (emailed to them when email is set up), or make one sign-up link for the role to put in a job ad: candidates enter their name, email and mobile, confirm their email with a code and go straight to the questions, and come back the same way. Before starting, candidates read how their answers are used, including that they are scored automatically and a person decides, and tick a box to agree; the date is saved. Each candidate's answers are scored with evidence, strengths, gaps and follow-up questions. A person always makes the decision; answers are deleted after 180 days." },
      { name: "Staff accounts", where: "RTO console › Staff accounts (admins only)", href: "/rto/team", status: "live", what: "Everyone on staff signs in with their own email and password. Admins add people, reset forgotten passwords and switch off the account of someone who leaves, which signs them out straight away. New people get a temporary password and choose their own the first time they sign in." },
      { name: "Activity log", where: "RTO console › Activity log (admins only)", href: "/rto/activity", status: "live", what: "A record of who did what and when: candidates invited, decisions made, questions edited, candidates deleted, answers and recordings viewed, and sign-ins. Filter by person or type of action, or download it as a spreadsheet." },
      { name: "Guide and What's new", where: "RTO console › Guide", href: "/rto/guide", status: "live", what: "This page. It lists every part of the platform and what changed recently, and is updated with every new feature." },
    ],
  },
  {
    id: "worker-app",
    name: "Worker app",
    who: "Students and graduates, on their phone",
    summary: "A phone app (added to the home screen from the browser) where workers get ready to work, keep their credentials current and pick up shifts.",
    features: [
      { name: "Sign up and sign in", where: "The CareMatch home page › Sign in or join", status: "live", note: "Codes go by email; text messages can be added later. Email needs to be set up on the server first.", what: "Students and graduates sign in with their email and a six-digit code we email them each time, so there is no password to forget. New students give their name, student ID, date of birth and mobile, and agree to the privacy notice; if the details match their enrolment they are in straight away, otherwise they wait for you under Sign-ups." },
      { name: "Privacy notice and consent", where: "Worker app › first time it opens (later: Me › Your privacy)", status: "live", note: "Ask whoever handles your legal and privacy obligations to check the wording, and set the privacy contact email on the server before real students use it.", what: "Before anything else, a student reads a short plain-English notice: what we collect (including checks, vaccinations and other health records, interview answers and the video intro), who can see it, where it is stored, that answers are scored automatically and that a person makes every decision. They must tick a box to agree; the date and wording are saved and appear in the activity log. The Overview shows a \"Privacy notice not agreed yet\" tag for anyone who hasn't. The full notice is on a public page anyone can read." },
      { name: "Today and Ready to work", where: "Worker app › Today", status: "live", what: "The worker's home screen. A Ready to work checklist shows the next step to becoming bookable (checks, interview, video intro), then their upcoming shifts and anything expiring." },
      { name: "Shifts: Best match", where: "Worker app › Shifts", status: "live", what: "Open shifts the worker is allowed to take, best fit first. They accept or pass on offers here. Shifts they can't take yet are hidden from booking, with the reason." },
      { name: "Shifts: Near me map", where: "Worker app › Shifts › Near me", status: "live", what: "The same shifts on a map and sorted by distance, with 5, 10 or 25 km filters. Distance is from the worker's saved suburb, or their phone's location if they tap \"Use my location\". A live location never leaves the phone." },
      { name: "Wallet", where: "Worker app › Wallet", status: "live", what: "Every credential the worker holds (first aid, CPR, NDIS screening, police check, visa and more), with status and expiry, sorted so what needs attention is first." },
      { name: "Adding their own checks", where: "Worker app › Wallet", status: "live", what: "Workers enter a check number (for example their NDIS screening). It stays pending until a reviewer confirms it on the official register." },
      { name: "Student visa hours", where: "Worker app › Today", status: "live", what: "For student visa holders: hours booked this fortnight against the 48 hour limit. The app won't let them book a shift that goes over, except in scheduled course breaks." },
      { name: "Screening interview", where: "Worker app › Me › AI screening interview", status: "standin", note: "Spoken answers use stand-in captions until automatic transcription is connected.", what: "Five written care scenarios, the same for everyone, answered by typing or by recording a video. Only the words are scored, never the video. The result is a band (Strong, Ready, Needs a conversation), never a pass or fail, and some results always go to a person to check." },
      { name: "Video intro", where: "Worker app › Me › Video intro", status: "standin", note: "Stand-in captions until automatic transcription is connected.", what: "A 60 to 120 second introduction. AI scores only what is said and how clearly, from the transcript; there is no facial or body-language analysis. Facilities watch the clip themselves. Workers can re-record or delete it any time." },
      { name: "Placement reference request", where: "Worker app › Me › Placement reference", status: "live", what: "A student asks for a reference from their placement supervisor. RTO staff then send the supervisor the link." },
      { name: "Shift alerts", where: "Worker app › Alerts", status: "live", what: "When a shift opens near the worker that they meet every check for, they get an alert and can accept it in one tap. Each worker picks how far they will travel (5 to 40 km) or turns alerts off. At most 5 a day, plus urgent ones. Alerts also go by email once an email account is set up on the server.", note: "Text messages and phone pop-up notifications are coming next." },
      { name: "Expiry alerts and refresher booking", where: "Worker app › Alerts", status: "standin", note: "In-app only for now; SMS comes with the security and sign-in work.", what: "Reminders before a credential expires, and booking into a CPR or first aid refresher straight from the alert." },
      { name: "Courses", where: "Worker app › Today › Training", status: "live", what: "Suggested courses based on what is expiring and what skills open shifts ask for. Shows which courses are free for this worker and lets them request paid ones." },
      { name: "Languages and culture", where: "Worker app › Me › Profile", status: "live", what: "Optional: languages the worker speaks and cultural or faith practices they know. This only ever helps a worker rank higher; it is never used to exclude anyone." },
    ],
  },
  {
    id: "facility-portal",
    name: "Facility portal",
    who: "Roster managers at partner aged care, NDIS and community providers",
    summary: "Where partner facilities post shifts and book workers who are already checked and compliant.",
    features: [
      { name: "Register and sign in", where: "The CareMatch home page › Care providers", status: "live", what: "A facility registers itself with a work email (confirmed with a code), its details and a password, and can set up straight away; it can post shifts once you approve it. Or you add it and we email its contact an invite link. Everyone signs in with their own email and password, and \"Forgot your password?\" emails a reset link." },
      { name: "Your team", where: "Facility portal › Your team", status: "live", what: "A facility's admins add the people who post shifts (each gets an invite link), send someone a new link, or remove someone, which signs them out straight away." },
      { name: "Post a shift", where: "Facility portal › Post a shift", status: "live", what: "Role, time, setting (aged care, NDIS, community), skills needed and whether children are involved. The compliance rules for that shift are applied automatically." },
      { name: "Shortlist with reasons", where: "Facility portal › a shift", status: "live", what: "A ranked list of workers who meet every compliance rule, each with plain reasons (for example a trainer-verified skill, or having worked at the site before). The page also shows how many workers were excluded and why." },
      { name: "Offer and booking", where: "Facility portal › a shift › Offer shift", status: "live", what: "The facility offers a shift to one worker and confirms first. The rules are checked again at the moment of booking, so a non-compliant booking can't happen. The facility employs and pays the worker." },
      { name: "Urgent fill", where: "Facility portal › Post a shift, or a shift › Urgent fill", status: "live", what: "For last-minute gaps: every worker nearby who meets every check is alerted at once, and the first to accept is booked straight away. Two people can never both get the shift. The facility chooses the range (5 to 25 km) and can widen it if nobody bites." },
      { name: "Favourites", where: "Facility portal › a shift", status: "live", what: "Star workers you'd like back; they are marked on future shortlists." },
      { name: "Residents' languages and culture", where: "Facility portal › Residents", status: "live", what: "Languages and cultural or faith practices common among residents or clients, used to rank workers who can help. Never a filter." },
    ],
  },
  {
    id: "ops",
    name: "Ops review queue",
    who: "Whoever checks documents and flagged AI results (sign in as \"CareMatch ops\")",
    summary: "The human check behind the automation: credentials to confirm on official registers, and interviews or videos the AI flagged or couldn't assess.",
    features: [
      { name: "Review queue", where: "Ops", status: "live", what: "Tasks open automatically and show on time, due soon or overdue. Targets: 24 hours for checks, 48 hours for interviews and videos. One reviewer claims a task at a time." },
      { name: "Confirm, reject or ask for more", where: "Ops › a task", status: "live", what: "Confirming needs a tick that the reviewer checked the official source. Rejecting or asking for more sends the worker a message. Asking for a new video deletes the old one." },
    ],
  },
  {
    id: "rules",
    name: "Rules behind matching",
    who: "Applies everywhere",
    summary: "The rules the platform enforces on its own, so nobody has to remember them.",
    features: [
      { name: "Compliance hard filters", status: "live", what: "Every shift needs first aid, CPR and the Code of Conduct. NDIS shifts need NDIS worker screening; aged care needs a police check or NDIS screening; community needs a police check; shifts with children need a WWCC; nurses need AHPRA. Credentials must still be valid when the shift ends, and bookings can't overlap.", note: "These rules still need legal sign-off." },
      { name: "Matching and ranking", status: "live", what: "Eligible workers are ranked on trainer-verified skills and units, having worked at the site before, travel distance, language (only ever a bonus) and a fair share for new graduates. Protected attributes such as age, gender or background are never inputs." },
      { name: "AI scoring", status: "standin", note: "Runs on the built-in stand-in scorer until an Anthropic API key is added on the server.", what: "AI reads only text: interview answers and video transcripts. It never sees faces or video. Any unsafe answer, borderline score or AI outage goes to a person instead of blocking the worker." },
    ],
  },
  {
    id: "running",
    name: "Running the platform",
    who: "Whoever looks after the server",
    summary: "How the system is hosted and kept safe.",
    features: [
      { name: "Hosting on your VPS", status: "live", what: "Runs on your Hostinger server in Docker, next to your existing Traefik. Updates are a few copy-paste commands, listed with each change." },
      { name: "Daily jobs and backups", status: "live", what: "Every night (Sydney time) the server backs up the database and recordings at 2:30, checks each backup can be read, sends expiry reminders and deletes old candidate data at 3:00, and at 4:00 practises restoring the newest backup to prove it works. Backups are kept for 14 days, and putting the site back to an earlier backup is one command.", note: "Backups sit on the same server until an off-server copy is set up (Hostinger's VPS backups, or cloud storage)." },
      { name: "Demo site", status: "live", what: "A second, separate copy of CareMatch filled with made-up students, facilities, shifts and job candidates, for showing partners, facilities and new staff. It has its own database, recordings and sign-ins, so nothing done there can reach real records, it never sends emails, and a banner on every page says it's the demo. It can be reset to fresh sample data with one command.", note: "Reached at the server's address with its own port number until a demo web address (for example demo.careers.capitalcareers.com.au) is pointed at it; recording videos needs that web address." },
      { name: "Live site without sample data", status: "live", what: "The live site can no longer load sample data. A one-off clean-up removes the made-up people, facilities, shifts and candidates and leaves every real student, import, staff account and log entry as it is; it shows what it will remove before changing anything." },
      { name: "Clickable demo", status: "live", what: "A private, in-browser copy of the app with sample people, for showing partners without touching real data." },
      { name: "Email for codes and links", status: "live", what: "Sign-in codes, invite links and password resets are sent from the email account set on the server. Without one, the live site can't send codes, so students and new facilities can't sign up; the demo site shows codes on screen instead.", note: "Set up the email account (any mailbox, for example from Hostinger) before inviting real students and facilities." },
      { name: "SMS and automatic transcription", status: "planned", what: "Text message reminders, and automatic captions for spoken answers and video intros (Amazon Transcribe, Sydney)." },
    ],
  },
];

export type ChangeEntry = {
  /** Sydney date, YYYY-MM-DD. */
  date: string;
  title: string;
  /** One or two plain sentences: what changed and what it means for the RTO. */
  body: string;
  /** The MODULES id it belongs to. */
  module: Module["id"];
  href?: string;
};

/** Newest first. Add new entries at the top. */
export const WHATS_NEW: ChangeEntry[] = [
  { date: "2026-12-05", module: "rto-console", href: "/rto/signups", title: "RTO console pages open straight away", body: "Pages such as Sign-ups no longer send you back to the start page when you came in through Staff accounts or reopened your browser. The start page also says what to do when there are no students or facilities yet." },
  { date: "2026-12-05", module: "worker-app", href: "/rto/signups", title: "Students sign up themselves", body: "Students sign in with their email and a code, with no password. A new student whose student ID and date of birth match your VETtrak import goes straight in; anyone else waits under Sign-ups for you to approve." },
  { date: "2026-12-05", module: "facility-portal", href: "/rto/facilities", title: "Facilities register and manage their own team", body: "Care providers can register themselves and post shifts once you approve them, or you can add one and email its contact an invite link. Each person signs in with their own password, can reset it by email, and facility admins add their own team." },
  { date: "2026-12-05", module: "rto-console", href: "/rto/hiring", title: "One sign-up link for a job", body: "Make a single link for a role to put in a job ad. Candidates give their name, email and mobile, confirm with an emailed code and start answering straight away. Private invite links are now emailed too." },
  { date: "2026-12-04", module: "running", title: "A separate demo site, and sample data off the live site", body: "Sample people now live on their own demo site, with a banner on every page, so you can show the platform without real student details on screen. The live site keeps only real records for the pilot." },
  { date: "2026-12-04", module: "rto-console", href: "/rto/import", title: "Easier imports for the pilot students", body: "Download templates showing what to export from VETtrak and your check records system, pick any column the import doesn't recognise, and download the rows that need fixing. Checks can now be matched by email or name as well as student ID, and re-importing a file never creates duplicates." },
  { date: "2026-12-04", module: "worker-app", href: "/rto", title: "Privacy notice and consent at sign-up", body: "The first time a student opens the worker app, they read a short plain-English privacy notice and must tick a box to agree before going further; the date is saved, and the Overview marks anyone who hasn't agreed yet. Job candidates see the same kind of notice, which now says their answers are scored automatically and a person makes the final decision." },
  { date: "2026-12-03", module: "rto-console", href: "/rto/hiring", title: "Score interviews against your own answer guide", body: "Add a model answer to each hiring question and tick which criteria it shows. Until AI scoring is switched on, every candidate is checked against that guide, so you can run the whole interview from invite to decision now; \"Score everyone again\" re-scores after you change the guide." },
  { date: "2026-12-02", module: "running", title: "Longer video answers upload again", body: "Recordings longer than about a minute failed to upload after staff sign-ins arrived. They now upload as before, for workers and for hiring candidates." },
  { date: "2026-12-02", module: "rto-console", href: "/rto/team", title: "Your own sign-in and an activity log", body: "The shared panel password is gone: each staff member signs in with their own account. Admins manage accounts and can see who invited, decided, edited, deleted or viewed what." },
  { date: "2026-12-02", module: "running", title: "Checked nightly backups", body: "Backups are now checked as they are made and test-restored every night, and the site can be put back to any of the last 14 days with one command." },
  { date: "2026-12-02", module: "facility-portal", title: "Shift alerts and urgent fill", body: "Workers are alerted when a shift they can take opens nearby, and can accept in one tap. Facilities can mark a shift urgent so every cleared worker nearby hears about it at once, and the first to accept gets it." },
  { date: "2026-12-02", module: "rto-console", href: "/rto/guide", title: "This guide and What's new", body: "A plain-language guide to every module, and this list of changes. It is updated with every new feature." },
  { date: "2026-12-02", module: "worker-app", title: "Near me map of open shifts", body: "Workers can see open shifts on a map and sorted by distance from their suburb or current location." },
  { date: "2026-12-01", module: "running", title: "Ready for your Hostinger server", body: "The platform now runs on your VPS alongside the existing Traefik, with a guided settings script, nightly backups and steps for moving to an Australian server later." },
  { date: "2026-12-01", module: "rto-console", href: "/rto/courses", title: "Course catalogue for the live server", body: "The real course list can be loaded on the server without adding any sample people." },
  { date: "2026-12-01", module: "running", title: "Demo matches the new design", body: "The clickable demo now looks the same as the real app." },
  { date: "2026-12-01", module: "rto-console", href: "/rto/hiring", title: "Staff hiring with AI interviews", body: "Interview candidates for RTO roles such as office administrator, with private links, your own questions and a weighted scoring guide." },
  { date: "2026-12-01", module: "worker-app", title: "Free training for active workers", body: "Workers who pick up shifts earn free refreshers, free CPD and a discount on accredited units. You set the rules in Courses." },
  { date: "2026-12-01", module: "worker-app", title: "Video answers to the interview", body: "Workers can say their interview answers on video instead of typing. Only the transcript is scored." },
  { date: "2026-12-01", module: "rto-console", title: "New look across every screen", body: "A calmer, cleaner design with dark mode, a page search (Ctrl+K or ⌘K) and clearer status labels." },
  { date: "2026-11-30", module: "rto-console", href: "/rto/import", title: "Import from VETtrak and your check records", body: "Bring in students, unit results and check records by CSV, with a preview before anything changes." },
  { date: "2026-11-30", module: "ops", title: "Ops review queue and credential checks", body: "Checks and flagged AI results go to a review queue with 24 and 48 hour targets. The outcomes report arrived at the same time." },
  { date: "2026-11-30", module: "rto-console", href: "/rto/badges", title: "Skill sign-offs, references, alerts, languages", body: "Trainer badges, placement references, expiry reminders with refresher booking, and language and culture matching." },
  { date: "2026-11-30", module: "worker-app", title: "AI screening interview and video intro", body: "Workers complete a scenario interview and a short video intro. AI scores the words only, and a person reviews anything flagged." },
  { date: "2026-11-30", module: "facility-portal", title: "First working version", body: "Worker wallet and Ready to work, facility shift posting with a compliant shortlist, booking, and the RTO overview." },
];
