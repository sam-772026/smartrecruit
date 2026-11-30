/** Shared button styles, used by <Button>, <ConfirmSubmit> and links that look like buttons. */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

/** Class string for anything that should look like a button (also used for <Link>). */
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", extra = "") {
  const v = {
    primary: "bg-accent text-on-accent hover:bg-accent-hover",
    secondary: "bg-raised text-ink border border-line-strong hover:bg-surface",
    ghost: "text-accent-ink hover:bg-accent-soft",
    danger: "bg-raised text-bad border border-line-strong hover:bg-bad-soft",
  }[variant];
  const s = { sm: "h-8 px-3 text-[13px]", md: "h-10 px-4 text-sm", lg: "h-12 px-5 text-[15px]" }[size];
  return `inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-control font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:opacity-60 ${v} ${s} ${extra}`;
}

