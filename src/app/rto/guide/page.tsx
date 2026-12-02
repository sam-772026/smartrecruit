import Link from "next/link";
import { requireSession } from "@/lib/session";
import { RtoShell } from "@/components/RtoShell";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { Icon } from "@/components/icons";
import { MODULES, STATUS_LABEL, WHATS_NEW, type ChangeEntry, type FeatureStatus } from "@/content/guide";

export const dynamic = "force-dynamic";

const STATUS_TONE = { live: "green", standin: "blue", planned: "grey" } as const satisfies Record<FeatureStatus, string>;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-02" → "2 Dec 2026". The dates are already Sydney dates, so no time zone maths. */
function fmtDate(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  return `${day} ${MONTHS[m - 1]} ${y}`;
}

const moduleName = (id: string) => MODULES.find((m) => m.id === id)?.name ?? "";

function groupByDate(entries: ChangeEntry[]) {
  const out: [string, ChangeEntry[]][] = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (last && last[0] === e.date) last[1].push(e);
    else out.push([e.date, [e]]);
  }
  return out;
}

function ChangeItem({ e }: { e: ChangeEntry }) {
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <p className="text-sm font-medium text-ink">
        {e.href ? <Link href={e.href} className="hover:text-accent-ink hover:underline">{e.title}</Link> : e.title}
      </p>
      <p className="mt-0.5 text-sm text-muted">{e.body}</p>
      <p className="mt-1 text-xs text-faint">{moduleName(e.module)}</p>
    </li>
  );
}

export default async function GuidePage() {
  await requireSession("rto");
  const recent = groupByDate(WHATS_NEW.slice(0, 4));

  return (
    <RtoShell>
      <PageHeader title="Guide" subtitle="Every part of CareMatch in plain language, and what changed recently. Updated with every new feature." />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-10">
          <nav aria-label="Modules">
            <SectionTitle>Modules</SectionTitle>
            <ul className="grid gap-2 sm:grid-cols-2">
              {MODULES.map((m) => (
                <li key={m.id}>
                  <a href={`#${m.id}`} className="flex h-full flex-col rounded-card border border-line bg-raised px-4 py-3 transition-colors hover:border-line-strong">
                    <span className="text-sm font-semibold text-ink">{m.name}</span>
                    <span className="mt-0.5 text-[13px] text-muted">{m.who} · {m.features.length} features</span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {(Object.keys(STATUS_LABEL) as FeatureStatus[]).map((s) => <Pill key={s} tone={STATUS_TONE[s]}>{STATUS_LABEL[s]}</Pill>)}
              <span>A stand-in works today with a temporary piece (for example typed captions) until the full version is connected.</span>
            </p>
          </nav>

          {MODULES.map((m) => (
            <section key={m.id} id={m.id} aria-labelledby={`${m.id}-h`} className="scroll-mt-24">
              <h2 id={`${m.id}-h`} className="text-[17px] font-semibold tracking-tight text-ink">{m.name}</h2>
              <p className="mt-1 text-sm text-muted">{m.summary}</p>
              <p className="mt-1 text-xs text-faint">Used by: {m.who}</p>
              <Card as="section" className="mt-3 divide-y divide-line p-0">
                {m.features.map((f) => (
                  <article key={f.name} className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <h3 className="text-sm font-semibold text-ink">{f.name}</h3>
                      <Pill tone={STATUS_TONE[f.status]}>{STATUS_LABEL[f.status]}</Pill>
                    </div>
                    <p className="mt-1 text-sm text-ink/90">{f.what}</p>
                    {f.note && <p className="mt-1.5 text-[13px] text-muted">{f.note}</p>}
                    {(f.where || f.href) && (
                      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                        {f.where && <span>{f.where}</span>}
                        {f.href && (
                          <Link href={f.href} className="inline-flex items-center gap-1 font-medium text-accent-ink hover:underline">
                            Open <Icon name="arrowRight" size={12} />
                          </Link>
                        )}
                      </p>
                    )}
                  </article>
                ))}
              </Card>
            </section>
          ))}

          <section id="all-changes" aria-labelledby="all-changes-h" className="scroll-mt-24">
            <h2 id="all-changes-h" className="text-[17px] font-semibold tracking-tight text-ink">All changes</h2>
            <p className="mt-1 text-sm text-muted">Everything added since the first version, newest first.</p>
            <ol className="mt-3 space-y-5">
              {groupByDate(WHATS_NEW).map(([date, items]) => (
                <li key={date}>
                  <p className="mb-2 text-[13px] font-semibold text-muted"><time dateTime={date}>{fmtDate(date)}</time></p>
                  <Card><ul className="divide-y divide-line">{items.map((e) => <ChangeItem key={e.title} e={e} />)}</ul></Card>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside aria-labelledby="whats-new-h" className="order-first lg:order-none">
          <div className="lg:sticky lg:top-8">
            <Card>
              <h2 id="whats-new-h" className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Icon name="star" size={16} className="text-accent" /> What&apos;s new
              </h2>
              <div className="mt-3 space-y-4">
                {recent.map(([date, items]) => (
                  <div key={date}>
                    <p className="mb-2 text-xs font-medium text-faint"><time dateTime={date}>{fmtDate(date)}</time></p>
                    <ul className="divide-y divide-line">{items.map((e) => <ChangeItem key={e.title} e={e} />)}</ul>
                  </div>
                ))}
              </div>
              <a href="#all-changes" className="mt-4 inline-block text-[13px] font-medium text-accent-ink hover:underline">See all changes</a>
            </Card>
          </div>
        </aside>
      </div>
    </RtoShell>
  );
}
