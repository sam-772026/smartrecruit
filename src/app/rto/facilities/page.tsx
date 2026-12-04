import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { SETTING_LABELS } from "@/lib/compliance";
import { formatMobile } from "@/lib/member-auth";
import { fmtDay } from "@/lib/time";
import { RtoShell } from "@/components/RtoShell";
import { Button, Card, ConfirmSubmit, EmptyState, PageHeader, Pill, SectionTitle, fieldClass } from "@/components/ui";
import { FormMessage } from "@/components/AuthShell";
import { InvitePersonForm, NewLinkButton } from "@/components/LinkForms";
import { addFacilityContact, facilityUserLink, reviewFacility } from "../accounts-actions";
import { AddFacilityForm } from "./AddFacilityForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Facilities · CareMatch" };

const STATUS = {
  PENDING: ["Waiting for approval", "amber"],
  APPROVED: ["Approved", "green"],
  DECLINED: ["Declined", "red"],
  PAUSED: ["Paused", "grey"],
} as const;

/** Facilities that registered themselves wait here for approval; staff can also add one and invite its contact. */
export default async function Facilities({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSession("rto");
  const sp = await searchParams;
  const facilities = await db.facility.findMany({
    include: { users: { where: { active: true }, orderBy: { createdAt: "asc" } }, _count: { select: { shifts: true } } },
    orderBy: { name: "asc" },
  });
  const pending = facilities.filter((f) => f.status === "PENDING").sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const rest = facilities.filter((f) => f.status !== "PENDING");

  return (
    <RtoShell>
      <PageHeader title="Facilities" subtitle="Care providers that post shifts. Each person on a facility's team signs in with their own email and password." />
      <FormMessage error={sp.error} ok={sp.ok} />

      <div className="mt-4 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section>
            <SectionTitle>Waiting for approval</SectionTitle>
            {pending.length === 0 ? (
              <Card><EmptyState icon="checkCircle" title="Nothing waiting">Facilities that register themselves show up here.</EmptyState></Card>
            ) : (
              <div className="space-y-3">
                {pending.map((f) => {
                  const contact = f.users[0];
                  return (
                    <Card key={f.id}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold">{f.name}</p>
                          <p className="text-sm text-muted">{SETTING_LABELS[f.setting]} · {f.suburb}{f.abn ? ` · ABN ${f.abn}` : ""}</p>
                          {contact && <p className="mt-1 text-sm">{contact.name} · {contact.email}{contact.phone ? ` · ${formatMobile(contact.phone)}` : ""}</p>}
                          <p className="mt-1 text-xs text-muted">Registered {fmtDay(f.createdAt)}. Check the ABN on abr.business.gov.au and that the contact works there before approving.</p>
                        </div>
                        <form action={reviewFacility}>
                          <input type="hidden" name="facilityId" value={f.id} />
                          <input type="hidden" name="status" value="APPROVED" />
                          <Button size="sm">Approve</Button>
                        </form>
                      </div>
                      <details className="mt-3 text-sm">
                        <summary className="cursor-pointer text-muted">Decline</summary>
                        <form action={reviewFacility} className="mt-2 space-y-2">
                          <input type="hidden" name="facilityId" value={f.id} />
                          <input type="hidden" name="status" value="DECLINED" />
                          <input name="note" maxLength={500} placeholder="Reason, emailed to them (optional)" className={fieldClass} />
                          <Button variant="danger" size="sm">Decline</Button>
                        </form>
                      </details>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          <section>
            <SectionTitle>All facilities</SectionTitle>
            <Card className="divide-y divide-line p-0">
              {rest.length === 0 && <EmptyState title="No facilities yet" />}
              {rest.map((f) => (
                <div key={f.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{f.name} <Pill tone={STATUS[f.status][1]} className="ml-1">{STATUS[f.status][0]}</Pill></p>
                      <p className="text-sm text-muted">{SETTING_LABELS[f.setting]} · {f.suburb} · {f._count.shifts} shifts posted</p>
                    </div>
                    {f.status === "APPROVED" && (
                      <form action={reviewFacility}>
                        <input type="hidden" name="facilityId" value={f.id} />
                        <input type="hidden" name="status" value="PAUSED" />
                        <ConfirmSubmit label="Pause access" variant="ghost" size="sm" title={`Pause ${f.name}?`} body="Its team is signed out and can't sign in until you restore it. Shifts and bookings stay." confirmLabel="Pause" />
                      </form>
                    )}
                    {(f.status === "PAUSED" || f.status === "DECLINED") && (
                      <form action={reviewFacility}>
                        <input type="hidden" name="facilityId" value={f.id} />
                        <input type="hidden" name="status" value="APPROVED" />
                        <Button variant="secondary" size="sm">{f.status === "PAUSED" ? "Restore access" : "Approve"}</Button>
                      </form>
                    )}
                  </div>
                  {f.users.length === 0 ? (
                    <details className="mt-2 text-sm">
                      <summary className="cursor-pointer text-accent-ink">No one can sign in yet: invite a contact</summary>
                      <div className="mt-3 max-w-sm">
                        <InvitePersonForm action={addFacilityContact} hidden={{ facilityId: f.id }} submitLabel="Send invite link" compact />
                      </div>
                    </details>
                  ) : (
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {f.users.map((u) => (
                        <li key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>{u.name}{u.isAdmin ? " (admin)" : ""}</span>
                          <span className="text-muted">{u.email}</span>
                          {!u.passwordHash && <Pill tone="amber">Invite not accepted</Pill>}
                          <NewLinkButton action={facilityUserLink} hidden={{ userId: u.id }} label={u.passwordHash ? "Password reset link" : "New invite link"} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </Card>
          </section>
        </div>

        <div>
          <SectionTitle>Add a facility</SectionTitle>
          <Card>
            <p className="mb-4 text-sm text-muted">It&apos;s approved straight away. We email the contact a link to choose their password; they can then add their own team.</p>
            <AddFacilityForm settings={Object.entries(SETTING_LABELS)} />
          </Card>
        </div>
      </div>
    </RtoShell>
  );
}
