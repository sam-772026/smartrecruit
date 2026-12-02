import { StaffShell, type NavItem } from "./StaffShell";

export const RTO_NAV: NavItem[] = [
  { href: "/rto", label: "Overview", icon: "home", section: "Students" },
  { href: "/rto/import", label: "Import records", icon: "upload", section: "Students" },
  { href: "/rto/badges", label: "Skill sign-offs", icon: "award", section: "Quality" },
  { href: "/rto/references", label: "References", icon: "message", section: "Quality" },
  { href: "/rto/refreshers", label: "Renewals and alerts", icon: "refresh", section: "Quality" },
  { href: "/rto/courses", label: "Courses", icon: "book", section: "Quality" },
  { href: "/rto/outcomes", label: "Outcomes", icon: "chart", section: "Reports" },
  { href: "/rto/hiring", label: "Staff hiring", icon: "users", section: "Team" },
  { href: "/rto/guide", label: "Guide and what's new", icon: "info", section: "Help" },
];

export function RtoShell({ children }: { children: React.ReactNode }) {
  return (
    <StaffShell title="Western Sydney campus" subtitle="RTO console" nav={RTO_NAV}>
      {children}
    </StaffShell>
  );
}
