import type { ReactNode } from "react";
import Link from "next/link";
import { Icon } from "./icons";
import { Button, Notice, fieldClass, labelClass } from "./ui";

/** The narrow, centred page used for every sign-up and sign-in step. */
export function AuthShell({ eyebrow, title, intro, children, footer }: { eyebrow?: string; title: string; intro?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-12 pb-safe">
      <Link href="/" aria-label="CareMatch home" className="mb-5 grid size-10 place-items-center rounded-[10px] bg-accent text-on-accent"><Icon name="heart" size={20} /></Link>
      {eyebrow && <p className="text-[13px] font-medium text-accent-ink">{eyebrow}</p>}
      <h1 className="text-[26px] font-semibold leading-tight tracking-tight">{title}</h1>
      {intro && <div className="mb-6 mt-1 text-sm text-muted">{intro}</div>}
      {!intro && <div className="mb-6" />}
      <div className="space-y-4">{children}</div>
      {footer && <div className="mt-8 space-y-1.5 text-xs text-faint">{footer}</div>}
    </main>
  );
}

/** Error or success text carried in the address after a form posts. */
export function FormMessage({ error, ok }: { error?: string; ok?: string }) {
  if (error) return <Notice tone="red">{error}</Notice>;
  if (ok) return <Notice tone="green">{ok}</Notice>;
  return null;
}

/**
 * Step two of every email sign-in: type the six-digit code. `hidden` carries whatever the action
 * needs besides the code (always the code's id).
 */
export function CodeForm({ action, hidden, email, demoCode, restartHref }: { action: (fd: FormData) => Promise<void>; hidden: Record<string, string>; email: string; demoCode?: string; restartHref: string }) {
  return (
    <>
      <p className="text-sm text-muted">We emailed a six-digit code to <span className="font-medium text-ink">{email}</span>. It works for 10 minutes. Check your junk folder if it hasn&apos;t arrived.</p>
      {demoCode && <Notice tone="blue">Email isn&apos;t set up on this server, so here is the code: <span className="tabular font-semibold">{demoCode}</span></Notice>}
      <form action={action} className="space-y-4">
        {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        {demoCode && <input type="hidden" name="d" value={demoCode} />}
        <label className={labelClass}>
          Code
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 \-]{6,8}" maxLength={8} required autoFocus className={`${fieldClass} tabular tracking-[0.3em]`} />
        </label>
        <Button size="lg" className="w-full">Continue</Button>
      </form>
      <Link href={restartHref} className="block text-center text-sm font-medium text-accent-ink">Use a different email or send a new code</Link>
    </>
  );
}
