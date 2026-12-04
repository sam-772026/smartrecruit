import { getStaff } from "@/lib/staff";
import { StaffShell, type NavItem } from "./StaffShell";

export const RTO_NAV: NavItem[] = [
  { href: "/rto", label: "Overview", icon: "home", section: "Students" },
  { href: "/rto/import", label: "Import records", icon: "upload", section: "Students" },
  { href: "/rto/signups", label: "Sign-ups", icon: "user", section: "Students" },
  { href: "/rto/facilities", label: "Facilities", icon: "calendar", section: "Facilities" },
  { href: "/rto/badges", label: "Skill sign-offs", icon: "award", section: "Quality" },
  { href: "/rto/references", label: "References", icon: "message", section: "Quality" },
  { href: "/rto/refreshers", label: "Renewals and alerts", icon: "refresh", section: "Quality" },
  { href: "/rto/courses", label: "Courses", icon: "book", section: "Quality" },
  { href: "/rto/outcomes", label: "Outcomes", icon: "chart", section: "Reports" },
  { href: "/rto/hiring", label: "Staff hiring", icon: "users", section: "Team" },
  { href: "/rto/guide", label: "Guide and what's new", icon: "info", section: "Help" },
];

const ADMIN_NAV: NavItem[] = [
  { href: "/rto/team", label: "Staff accounts", icon: "shield", section: "Admin" },
  { href: "/rto/activity", label: "Activity log", icon: "list", section: "Admin" },
];

export async function RtoShell({ children }: { children: React.ReactNode }) {
  const me = await getStaff();
  return (
    <StaffShell title="Western Sydney campus" subtitle="RTO console" nav={me?.isAdmin ? [...RTO_NAV, ...ADMIN_NAV] : RTO_NAV}>
      {children}
    </StaffShell>
  );
}
