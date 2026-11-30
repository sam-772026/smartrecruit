import { StaffShell } from "./StaffShell";

export function OpsShell({ who, children }: { who: string; children: React.ReactNode }) {
  return (
    <StaffShell
      title="Review queue"
      subtitle={`CareMatch ops · ${who}`}
      nav={[
        { href: "/ops", label: "Open items", icon: "inbox" },
        { href: "/ops?view=done", label: "Done today", icon: "checkCircle" },
      ]}
    >
      {children}
    </StaffShell>
  );
}
