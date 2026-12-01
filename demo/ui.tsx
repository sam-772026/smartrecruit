/**
 * Demo copies of the app's components (src/components/ui.tsx, StaffShell, the worker tab bar).
 * Same tokens and classes as the app (see DESIGN.md), without Next.js links or server actions.
 */
import React from "react";
import { Icon, type IconName } from "../src/components/icons";
import { buttonClass } from "../src/components/button-class";

export { Icon, type IconName };

export const tones = { green: "text-ok", amber: "text-warn", red: "text-bad", blue: "text-info", grey: "text-muted" };

/** Status as a dot and a word; grey is a neutral tag. */
export const Pill = ({ tone = "grey", children }: { tone?: keyof typeof tones; children: React.ReactNode }) =>
  tone === "grey" ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-xs font-medium text-muted">{children}</span>
  ) : (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold ${tones[tone]}`}>
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );

export const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => {
  const pad = /(^|\s)p-\d/.test(className) ? "" : "p-4";
  return <div className={`rounded-card border border-line bg-raised ${pad} ${className}`}>{children}</div>;
};

export const Btn = ({ children, variant = "primary", className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) => {
  const size = /\btext-xs\b|\bpy-1\b|\bpy-1\.5\b/.test(className) ? "sm" : "md";
  const extra = className.replace(/\b(px|py)-[\d.]+\b|\btext-xs\b/g, "").trim();
  return <button className={buttonClass(variant, size, extra)} {...rest}>{children}</button>;
};

export const Progress = ({ value, max, tone = "brand" }: { value: number; max: number; tone?: "brand" | "amber" }) => (
  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}>
    <div className={`h-full rounded-full ${tone === "amber" ? "bg-warn" : "bg-accent"}`} style={{ width: `${Math.max(0, Math.min(100, max ? (value / max) * 100 : 0))}%` }} />
  </div>
);

/** Section label: sentence case, quiet. */
export const Title = ({ children }: { children: React.ReactNode }) => <h2 className="mb-2 text-[13px] font-semibold text-muted">{children}</h2>;

const noticeTone = {
  green: ["bg-ok-soft", "checkCircle", "text-ok"],
  red: ["bg-bad-soft", "alert", "text-bad"],
  amber: ["bg-warn-soft", "alert", "text-warn"],
} as const;

/** Feedback after an action (the app's Notice). */
export const Banner = ({ tone, children }: { tone: "green" | "red" | "amber"; children: React.ReactNode }) => {
  const [box, icon, ic] = noticeTone[tone];
  return (
    <div role={tone === "red" ? "alert" : "status"} className={`flex animate-fade-in items-start gap-2.5 rounded-card px-3.5 py-3 text-sm text-ink ${box}`}>
      <Icon name={icon} className={`mt-px ${ic}`} />
      <div className="min-w-0">{children}</div>
    </div>
  );
};

export type StaffNavItem<K extends string> = { key: K; label: string; icon: IconName; section?: string; badge?: number };

/** The app's StaffShell: left sidebar with sections on desktop, a scrolling top bar on phones. */
export function StaffFrame<K extends string>({ title, subtitle, nav, active, onSelect, onSwitch, children }: {
  title: string; subtitle: string; nav: StaffNavItem<K>[]; active: K | null; onSelect: (k: K) => void; onSwitch: () => void; children: React.ReactNode;
}) {
  let last: string | undefined;
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur lg:flex lg:h-screen lg:flex-col lg:border-b-0 lg:border-r lg:bg-surface/60">
        <div className="flex items-center gap-2.5 px-5 pb-3 pt-4 lg:pb-4 lg:pt-5">
          <span aria-hidden="true" className="grid size-7 place-items-center rounded-[7px] bg-accent text-on-accent"><Icon name="heart" size={15} /></span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">{title}</p>
            <p className="truncate text-xs text-muted">{subtitle}</p>
          </div>
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
          {nav.map((it) => {
            const on = it.key === active;
            const header = it.section && it.section !== last ? it.section : null;
            last = it.section;
            return (
              <div key={it.key} className="contents">
                {header && <p className="hidden px-2 pb-1 pt-4 text-xs font-medium text-faint lg:block">{header}</p>}
                <button
                  onClick={() => onSelect(it.key)}
                  aria-current={on ? "page" : undefined}
                  className={`flex shrink-0 items-center gap-2.5 rounded-control px-2.5 py-2 text-left text-sm font-medium transition-colors ${on ? "bg-surface text-ink" : "text-muted hover:bg-surface hover:text-ink"}`}
                >
                  <Icon name={it.icon} className={on ? "text-accent" : ""} />
                  <span className="flex-1">{it.label}</span>
                  {!!it.badge && <span className="tabular rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-5 text-on-accent">{it.badge}</span>}
                </button>
              </div>
            );
          })}
        </nav>
        <div className="hidden border-t border-line p-3 lg:mt-auto lg:block">
          <button onClick={onSwitch} className="flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-ink">
            <Icon name="logout" />
            Switch user
          </button>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        {children}
        <div className="mt-10 border-t border-line pt-4 lg:hidden">
          <button onClick={onSwitch} className="text-sm font-medium text-muted hover:text-ink">Switch user</button>
        </div>
      </main>
    </div>
  );
}

/** Page title block at the top of a staff page. */
export const PageHeader = ({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div className="min-w-0">
      <h1 className="text-[22px] font-semibold tracking-tight text-ink sm:text-2xl">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);
