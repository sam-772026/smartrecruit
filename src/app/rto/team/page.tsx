import { requireAdmin } from "@/lib/staff";
import { db } from "@/lib/db";
import { RtoShell } from "@/components/RtoShell";
import { Button, Card, ConfirmSubmit, Notice, Pill, SectionTitle, TableWrap, tdClass, thClass } from "@/components/ui";
import { setStaffActive, setStaffAdmin } from "@/app/staff-actions";
import { AddStaffForm, ResetPasswordButton } from "./TeamForms";

export const dynamic = "force-dynamic";

const when = (d: Date | null) => (d ? d.toLocaleString("en-AU", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" }) : "Never");

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const me = await requireAdmin();
  const { error } = await searchParams;
  const staff = await db.staffUser.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] });

  return (
    <RtoShell>
      <h1 className="mb-1 text-[22px] font-semibold tracking-tight">Staff accounts</h1>
      <p className="mb-5 text-sm text-muted">Everyone signs in with their own account, so the activity log shows who did what. Admins can manage accounts and read the log.</p>
      {error && <div className="mb-4"><Notice tone="red">{error}</Notice></div>}

      <Card className="mb-6 overflow-hidden">
        <TableWrap>
          <table className="w-full text-sm">
            <thead>
              <tr><th className={thClass}>Name</th><th className={`${thClass} hidden sm:table-cell`}>Email</th><th className={`${thClass} hidden md:table-cell`}>Last sign-in</th><th className={thClass}>Status</th><th className={thClass}><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {staff.map((u) => (
                <tr key={u.id} className={u.active ? "" : "text-muted"}>
                  <td className={tdClass}>
                    <span className="font-medium">{u.name}</span>{u.id === me.id && <span className="text-muted"> (you)</span>}
                    <span className="block text-xs text-muted sm:hidden">{u.email}</span>
                  </td>
                  <td className={`${tdClass} hidden sm:table-cell`}>{u.email}</td>
                  <td className={`${tdClass} hidden md:table-cell`}>{when(u.lastSignInAt)}</td>
                  <td className={`${tdClass} space-x-1 whitespace-nowrap`}>
                    {u.isAdmin && <Pill tone="blue">Admin</Pill>}
                    {!u.active && <Pill>Switched off</Pill>}
                    {u.active && u.mustChangePassword && <Pill tone="amber">Temporary password</Pill>}
                    {u.lockedUntil && u.lockedUntil > new Date() && <Pill tone="red">Paused</Pill>}
                  </td>
                  <td className={`${tdClass} whitespace-nowrap text-right`}>
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {u.active && <ResetPasswordButton staffId={u.id} name={u.name} />}
                      {u.id !== me.id && (
                        <form action={setStaffAdmin}>
                          <input type="hidden" name="staffId" value={u.id} />
                          <input type="hidden" name="isAdmin" value={u.isAdmin ? "0" : "1"} />
                          <Button variant="ghost" size="sm">{u.isAdmin ? "Remove admin" : "Make admin"}</Button>
                        </form>
                      )}
                      {u.id !== me.id && (
                        <form action={setStaffActive}>
                          <input type="hidden" name="staffId" value={u.id} />
                          <input type="hidden" name="active" value={u.active ? "0" : "1"} />
                          {u.active ? (
                            <ConfirmSubmit label="Switch off" variant="ghost" size="sm" className="text-bad" title={`Switch off ${u.name}'s account?`} body="They are signed out straight away and can't sign in again until an admin switches the account back on." confirmLabel="Switch off" />
                          ) : (
                            <Button variant="ghost" size="sm">Switch on</Button>
                          )}
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>

      <SectionTitle>Add someone</SectionTitle>
      <Card className="max-w-lg p-5">
        <AddStaffForm />
      </Card>
      <p className="mt-4 max-w-lg text-sm text-muted">
        When someone leaves, switch their account off: they are signed out straight away and can&apos;t sign back in. Their past actions stay in the log under their name.
      </p>
    </RtoShell>
  );
}
