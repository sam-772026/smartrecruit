/** Plain-English names for logged actions, for the activity log page and its download. */
export const ACTION_LABELS: Record<string, string> = {
  "hiring.role.created": "Created a hiring role",
  "hiring.role.updated": "Edited questions or settings",
  "hiring.role.copied": "Copied a hiring role",
  "hiring.role.opened": "Opened a role to candidates",
  "hiring.role.closed": "Closed a role",
  "hiring.candidate.invited": "Invited a candidate",
  "hiring.candidate.link-reissued": "Sent a candidate a new link",
  "hiring.candidate.viewed": "Opened a candidate's answers",
  "hiring.clip.viewed": "Played a candidate recording",
  "hiring.candidate.decided": "Recorded a decision",
  "hiring.candidate.deleted": "Deleted a candidate",
  "hiring.candidate.consented": "Candidate agreed to the notice",
  "worker.privacy.consented": "Student agreed to the privacy notice",
  "hiring.candidate.submitted": "Candidate submitted answers",
  "hiring.candidate.scored": "Answers scored",
  "hiring.clip.uploaded": "Candidate recorded an answer",
  "staff.signed-in": "Signed in",
  "staff.signed-out": "Signed out",
  "staff.sign-in-failed": "Failed sign-in",
  "staff.password-changed": "Changed own password",
  "staff.password-reset": "Reset a staff password",
  "staff.added": "Added a staff account",
  "staff.deactivated": "Switched off a staff account",
  "staff.reactivated": "Switched a staff account back on",
  "staff.made-admin": "Made someone an admin",
  "staff.admin-removed": "Removed admin rights",
  "video.viewed": "Watched a worker video",
  "interview.clip.viewed": "Played a worker interview recording",
  "outcomes.exported": "Downloaded the outcomes report",
  "activity.exported": "Downloaded the activity log",
  "badge.awarded": "Awarded a skill badge",
  "badge.revoked": "Revoked a skill badge",
  "reference.link_issued": "Sent a reference link",
  "import.created": "Imported student records",
  "import.updated": "Updated student records by import",
};

export const actionLabel = (a: string) => ACTION_LABELS[a] ?? a.replace(/[._-]+/g, " ");

/** The groups offered in the activity log filter. */
export const ACTION_GROUPS: { id: string; label: string; match: (a: string) => boolean }[] = [
  { id: "key", label: "Key staff actions", match: (a) => /^hiring\.(role\.|candidate\.(invited|link-reissued|viewed|decided|deleted)|clip\.viewed)|^staff\.(added|deactivated|reactivated|made-admin|admin-removed|password-reset)|^(video|interview\.clip)\.viewed|^outcomes\.exported/.test(a) },
  { id: "recordings", label: "Recordings and answers viewed", match: (a) => /\.viewed$/.test(a) },
  { id: "hiring", label: "All hiring", match: (a) => a.startsWith("hiring.") },
  { id: "consents", label: "Privacy consents", match: (a) => /\.consented$/.test(a) },
  { id: "signins", label: "Sign-ins", match: (a) => a.startsWith("staff.sign") },
  { id: "accounts", label: "Staff accounts", match: (a) => a.startsWith("staff.") && !a.startsWith("staff.sign") },
  { id: "all", label: "Everything", match: () => true },
];

/** Action names for a group, as a Prisma filter (the database can't run the regexes above). */
export function groupWhere(id: string, known: string[]): { action?: { in: string[] } } {
  const g = ACTION_GROUPS.find((x) => x.id === id) ?? ACTION_GROUPS[0];
  return g.id === "all" ? {} : { action: { in: known.filter(g.match) } };
}

export function csvCell(v: unknown): string {
  let s = v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheets running it as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
