import { StaffShell } from "./StaffShell";

export function OpsShell({ who, children }: { who: string; children: React.ReactNode }) {
  return (
    <StaffShell title={`Review queue · ${who}`} subtitle="Ops" nav={[["/ops", "Queue"], ["/ops?view=done", "Done today"]]}>
      {children}
    </StaffShell>
  );
}
