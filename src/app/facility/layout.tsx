import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { StaffShell } from "@/components/StaffShell";
import { SETTING_LABELS } from "@/lib/compliance";

export default async function FacilityLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession("facility");
  const f = await db.facility.findUnique({ where: { id: s.id } });
  if (!f) redirect("/");
  return (
    <StaffShell title={f.name} subtitle={`Facility portal · ${SETTING_LABELS[f.setting]}`} nav={[["/facility", "Shifts"], ["/facility/new", "Post a shift"], ["/facility/profile", "Residents"]]}>
      {children}
    </StaffShell>
  );
}
