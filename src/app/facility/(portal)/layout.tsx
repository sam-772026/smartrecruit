import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getMember } from "@/lib/member";
import { StaffShell, type NavItem } from "@/components/StaffShell";
import { Notice } from "@/components/ui";
import { SETTING_LABELS } from "@/lib/compliance";

export default async function FacilityLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession("facility");
  const f = await db.facility.findUnique({ where: { id: s.id } });
  if (!f) redirect("/");
  const m = await getMember();
  const nav: NavItem[] = [
    { href: "/facility", label: "Shifts", icon: "calendar" },
    { href: "/facility/new", label: "Post a shift", icon: "plus" },
    { href: "/facility/profile", label: "Residents", icon: "users" },
    ...(m?.kind !== "facility" || m.isAdmin ? [{ href: "/facility/team", label: "Your team", icon: "shield" } as NavItem] : []),
  ];
  return (
    <StaffShell title={f.name} subtitle={`Facility portal · ${SETTING_LABELS[f.setting]}`} nav={nav}>
      {f.status === "PENDING" && (
        <Notice tone="amber" className="mb-6">
          Thanks for registering. Our team is checking your facility, usually within one working day, and we&apos;ll email you when it&apos;s approved. You can set up your residents and team now; posting shifts opens once you&apos;re approved.
        </Notice>
      )}
      {children}
    </StaffShell>
  );
}
