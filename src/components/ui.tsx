import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-black/5 bg-white p-4 shadow-sm ${className}`}>{children}</div>;
}

const tones = {
  green: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
  red: "bg-rose-50 text-rose-800 ring-rose-600/20",
  grey: "bg-zinc-100 text-zinc-700 ring-zinc-500/20",
  blue: "bg-sky-50 text-sky-800 ring-sky-600/20",
};

export function Pill({ tone = "grey", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tones[tone]}`}>{children}</span>;
}

export function Button({ children, variant = "primary", className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" }) {
  const v = {
    primary: "bg-brand-600 text-white hover:bg-brand-700",
    secondary: "bg-white text-ink ring-1 ring-inset ring-zinc-300 hover:bg-zinc-50",
    ghost: "text-brand-700 hover:bg-brand-50",
  }[variant];
  return (
    <button className={`inline-flex items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold transition ${v} ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function Progress({ value, max, tone = "brand" }: { value: number; max: number; tone?: "brand" | "amber" | "red" }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const c = { brand: "bg-brand-500", amber: "bg-amber-500", red: "bg-rose-500" }[tone];
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200">
      <div className={`h-full ${c}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">{children}</h2>
      {action}
    </div>
  );
}
