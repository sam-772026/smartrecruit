import { db } from "@/lib/db";
import { signIn } from "./actions";
import { SETTING_LABELS } from "@/lib/compliance";
import { Avatar } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import Link from "next/link";
import { requireStaff } from "@/lib/staff";
import { signOutStaff } from "./staff-actions";

export const dynamic = "force-dynamic";

const STAGE_LABEL: Record<string, string> = {
  ENROLLED: "Enrolled",
  PLACEMENT: "On placement",
  JOB_READY: "Job ready",
  ACTIVE: "Active",
  EMPLOYED: "Employed",
};

export default async function Home({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const me = await requireStaff();
  const { denied } = await searchParams;
  const [workers, facilities] = await Promise.all([
    db.worker.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, stage: true, visaType: true } }),
    db.facility.findMany({ orderBy: { name: "asc" } }),
  ]);

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <nav aria-label="Account" className="mb-6 flex flex-wrap items-center justify-end gap-x-5 gap-y-2 text-sm text-muted sm:mb-14">
        <span>Signed in as <Link href="/account" className="font-medium text-ink hover:underline">{me.name}</Link></span>
        {me.isAdmin && <Link href="/rto/team" className="hover:text-ink">Staff accounts</Link>}
        {me.isAdmin && <Link href="/rto/activity" className="hover:text-ink">Activity log</Link>}
        <form action={signOutStaff}><button className="font-medium hover:text-ink">Sign out</button></form>
      </nav>
      {denied && <p role="alert" className="mb-6 rounded-card bg-bad-soft px-3.5 py-3 text-sm">Only admins can open that page.</p>}
      <div className="mb-10 max-w-2xl">
        <span aria-hidden="true" className="mb-5 grid size-10 place-items-center rounded-[10px] bg-accent text-on-accent"><Icon name="heart" size={20} /></span>
        <h1 className="text-[32px] font-semibold leading-tight tracking-tight sm:text-[40px]">CareMatch</h1>
        <p className="mt-2 text-[17px] text-muted">Trained by us, verified once, ready for every shift.</p>
        <p className="mt-4 text-sm text-muted">
          {process.env.DEMO_MODE === "1" ? "Demo site, Western Sydney. Choose who to sign in as. Everyone here is fictional sample data." : "Choose who to sign in as."}
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-3 md:items-start">
        <Group icon="user" title="Worker app" note="Mobile app. Best on a phone.">
          {workers.map((w) => (
            <PersonaButton key={w.id} kind="worker" id={w.id} label={w.name} detail={`${STAGE_LABEL[w.stage]}${w.visaType === "STUDENT" ? " · student visa" : ""}`} avatar />
          ))}
        </Group>

        <Group icon="calendar" title="Facility portal" note="Post shifts, see a compliant shortlist, book.">
          {facilities.map((f) => (
            <PersonaButton key={f.id} kind="facility" id={f.id} label={f.name} detail={SETTING_LABELS[f.setting]} />
          ))}
        </Group>

        <div className="space-y-5">
          <Group icon="book" title="RTO console" note="Cohort readiness, skills, references and renewals.">
            <PersonaButton kind="rto" id="rto" label="Western Sydney campus" detail="RTO admin" />
          </Group>
          <Group icon="inbox" title="CareMatch ops" note="Verify checks and review flagged interviews.">
            <PersonaButton kind="ops" id="K. Morgan" label="K. Morgan" detail="Review queue" />
          </Group>
        </div>
      </div>
    </main>
  );
}

function Group({ icon, title, note, children }: { icon: IconName; title: string; note: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-raised">
      <div className="flex items-start gap-3 border-b border-line p-4">
        <Icon name={icon} className="mt-0.5 text-accent-ink" />
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="text-[13px] text-muted">{note}</p>
        </div>
      </div>
      <ul className="p-1.5">{children}</ul>
    </section>
  );
}

function PersonaButton({ kind, id, label, detail, avatar }: { kind: string; id: string; label: string; detail: string; avatar?: boolean }) {
  return (
    <li>
      <form action={signIn}>
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="id" value={id} />
        <button className="group flex w-full items-center gap-3 rounded-control px-2.5 py-2 text-left transition-colors hover:bg-surface">
          {avatar && <Avatar name={label} size="sm" />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{label}</span>
            <span className="block truncate text-xs text-muted">{detail}</span>
          </span>
          <Icon name="chevronRight" size={16} className="text-faint transition-transform group-hover:translate-x-0.5" />
        </button>
      </form>
    </li>
  );
}
