import { StaffShell } from "./StaffShell";

export const RTO_NAV: [string, string][] = [
  ["/rto", "Pipeline"],
  ["/rto/badges", "Badges"],
  ["/rto/references", "References"],
  ["/rto/refreshers", "Refreshers and alerts"],
  ["/rto/courses", "Courses"],
  ["/rto/import", "Import"],
  ["/rto/outcomes", "Outcomes"],
  ["/rto/hiring", "Staff hiring"],
];

export function RtoShell({ children }: { children: React.ReactNode }) {
  return (
    <StaffShell title="Western Sydney campus" subtitle="RTO console" nav={RTO_NAV}>
      {children}
    </StaffShell>
  );
}
