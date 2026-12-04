import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getMember } from "@/lib/member";
import { fmtDay } from "@/lib/time";
import { Card, ConfirmSubmit, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { FormMessage } from "@/components/AuthShell";
import { InvitePersonForm, NewLinkButton } from "@/components/LinkForms";
import { addTeamMember, removeTeamMember, resendTeamLink } from "@/app/facility-auth-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your team · CareMatch" };

/** Facility admins add the people who post shifts and book workers. Each signs in with their own email. */
export default async function FacilityTeam({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("facility");
  const sp = await searchParams;
  const m = await getMember();
  const canManage = m?.kind === "facility" && m.isAdmin;
  const users = await db.facilityUser.findMany({ where: { facilityId: s.id, active: true }, orderBy: { name: "asc" } });

  return (
    <div className="max-w-3xl">
      <PageHeader title="Your team" subtitle="Everyone here can post shifts and book workers. Admins can also add and remove people." />
      <FormMessage error={sp.error} ok={sp.ok} />
      <SectionTitle>{users.length} {users.length === 1 ? "person" : "people"}</SectionTitle>
      <Card className="mb-8 divide-y divide-line p-0">
        {users.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{u.name} {u.isAdmin && <Pill className="ml-1">Admin</Pill>}</p>
              <p className="text-sm text-muted">{u.email}</p>
            </div>
            {!u.passwordHash ? <Pill tone="amber">Invite not accepted yet</Pill> : <span className="text-xs text-muted">{u.lastSignInAt ? `Last signed in ${fmtDay(u.lastSignInAt)}` : "Not signed in yet"}</span>}
            {canManage && u.id !== m.userId && (
              <div className="flex items-center gap-1">
                <NewLinkButton action={resendTeamLink} hidden={{ userId: u.id }} label={u.passwordHash ? "Send password reset" : "Send invite again"} />
                <form action={removeTeamMember}>
                  <input type="hidden" name="userId" value={u.id} />
                  <ConfirmSubmit label="Remove" variant="ghost" size="sm" title={`Remove ${u.name}?`} body="They are signed out and can no longer sign in. Shifts they posted stay." confirmLabel="Remove" />
                </form>
              </div>
            )}
          </div>
        ))}
      </Card>
      {canManage ? (
        <>
          <SectionTitle>Add someone</SectionTitle>
          <Card>
            <p className="mb-4 text-sm text-muted">We&apos;ll email them a link to choose their own password.</p>
            <InvitePersonForm action={addTeamMember} submitLabel="Add and send invite" adminLabel="Admin (can add and remove people)" />
          </Card>
        </>
      ) : (
        <p className="text-sm text-muted">Ask an admin on your team to add or remove people.</p>
      )}
    </div>
  );
}
