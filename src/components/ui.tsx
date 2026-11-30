import type { ReactNode } from "react";
import Link from "next/link";
import { Icon, type IconName } from "./icons";
export { Button, ConfirmSubmit } from "./ui-client";

/*
 * CareMatch shared components. Pages compose these instead of styling raw elements, so every
 * screen shares one visual language. See DESIGN.md for when to use each.
 */

export { buttonClass, type ButtonVariant, type ButtonSize } from "./button-class";
import { buttonClass, type ButtonVariant, type ButtonSize } from "./button-class";

export function LinkButton({ href, children, variant = "primary", size = "md", className = "", icon }: { href: string; children: ReactNode; variant?: ButtonVariant; size?: ButtonSize; className?: string; icon?: IconName }) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </Link>
  );
}

export function Card({ children, className = "", as: As = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "article" | "li" }) {
  const pad = /(^|\s)p-\d/.test(className) ? "" : "p-4";
  return <As className={`rounded-card border border-line bg-raised ${pad} ${className}`}>{children}</As>;
}

const tones = {
  green: "text-ok",
  amber: "text-warn",
  red: "text-bad",
  blue: "text-info",
  grey: "text-muted",
};
export type Tone = keyof typeof tones;

/**
 * Status: a coloured dot and a word. Colour is never the only signal; the word carries the meaning.
 * tone="grey" renders as a neutral tag (skills, attributes) instead of a status.
 */
export function Pill({ tone = "grey", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  if (tone === "grey") {
    return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-xs font-medium text-muted ${className}`}>{children}</span>;
  }
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold ${tones[tone]} ${className}`}>
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
}

export function Progress({ value, max, tone = "brand", label }: { value: number; max: number; tone?: "brand" | "amber" | "red"; label?: string }) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  const c = { brand: "bg-accent", amber: "bg-warn", red: "bg-bad" }[tone];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)} aria-label={label}>
      <div className={`h-full rounded-full transition-[width] duration-500 ${c}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Section heading: sentence case, quiet, with an optional action on the right. */
export function SectionTitle({ children, action, as: As = "h2" }: { children: ReactNode; action?: ReactNode; as?: "h2" | "h3" }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <As className="text-[13px] font-semibold text-muted">{children}</As>
      {action}
    </div>
  );
}

/** Page title block used at the top of every staff page. */
export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const noticeTone = {
  green: ["bg-ok-soft text-ink", "checkCircle", "text-ok"],
  red: ["bg-bad-soft text-ink", "alert", "text-bad"],
  amber: ["bg-warn-soft text-ink", "alert", "text-warn"],
  blue: ["bg-info-soft text-ink", "info", "text-info"],
} as const;

/** Inline feedback after an action. Announced to screen readers. */
export function Notice({ tone, children, className = "" }: { tone: keyof typeof noticeTone; children: ReactNode; className?: string }) {
  const [box, icon, ic] = noticeTone[tone];
  return (
    <div role={tone === "red" ? "alert" : "status"} className={`flex animate-fade-in items-start gap-2.5 rounded-card px-3.5 py-3 text-sm ${box} ${className}`}>
      <Icon name={icon} className={`mt-px ${ic}`} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A figure with its label. Pass target to show progress against a goal. */
export function Stat({ label, value, hint, target, tone }: { label: string; value: ReactNode; hint?: ReactNode; target?: { value: number; goal: number }; tone?: "bad" }) {
  return (
    <div className={`rounded-card border border-line bg-raised p-4 ${tone === "bad" ? "border-bad/40" : ""}`}>
      <p className="text-[13px] text-muted">{label}</p>
      <p className={`tabular mt-1 text-[26px] font-semibold leading-none tracking-tight ${tone === "bad" ? "text-bad" : "text-ink"}`}>{value}</p>
      {target && (
        <div className="relative mt-3 h-1.5 rounded-full bg-surface" aria-hidden="true">
          <div className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${Math.min(100, target.value)}%` }} />
          <div className="absolute -inset-y-1 w-0.5 rounded bg-ink" style={{ left: `${target.goal}%` }} />
        </div>
      )}
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function EmptyState({ icon = "inbox", title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      <span className="mb-3 grid size-10 place-items-center rounded-full bg-surface text-muted"><Icon name={icon} /></span>
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  const s = { sm: "size-7 text-[11px]", md: "size-9 text-xs", lg: "size-12 text-sm" }[size];
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full bg-surface font-semibold text-muted ${s}`}>{initials}</span>;
}

/** Shared form field styles. */
export const fieldClass = "mt-1.5 block h-10 w-full rounded-control border border-line-strong bg-raised px-3 text-base text-ink transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm";
export const textareaClass = "mt-1.5 block w-full rounded-control border border-line-strong bg-raised px-3 py-2 text-base text-ink transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm";
export const labelClass = "block text-sm font-medium text-ink";

/** A table that scrolls sideways on small screens instead of breaking the page. */
export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto">{children}</div>;
}
export const thClass = "border-b border-line bg-surface px-4 py-2 text-left text-xs font-medium text-muted";
export const tdClass = "border-b border-line px-4 py-3 align-top";
