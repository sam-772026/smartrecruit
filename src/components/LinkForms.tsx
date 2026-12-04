"use client";
import { useActionState } from "react";
import type { LinkState } from "@/app/facility-auth-actions";
import { Button, Notice, fieldClass, labelClass } from "./ui";

type Action = (s: LinkState, fd: FormData) => Promise<LinkState>;

/** Shows a new invite or password link once, and whether it was emailed. */
export function LinkResult({ state }: { state: LinkState }) {
  if (!state?.link) return null;
  return (
    <div className="rounded-card border border-line bg-surface p-4 text-sm">
      <p className="font-medium">{state.ok} {state.emailed ? "We've emailed them the link." : "Email isn't set up on this server, so send them this link yourself:"}</p>
      <p className="mt-2 select-all break-all font-mono text-[13px]">{state.link}</p>
      <p className="mt-2 text-muted">It works once. They choose their own password with it.</p>
    </div>
  );
}

/** Name and email, then an invite link. Used by facility admins for their team. */
export function InvitePersonForm({ action, submitLabel, adminLabel, hidden = {}, compact }: { action: Action; submitLabel: string; adminLabel?: string; hidden?: Record<string, string>; compact?: boolean }) {
  const [state, run] = useActionState<LinkState, FormData>(action, undefined);
  if (compact && state?.link) return <LinkResult state={state} />;
  return (
    <form action={run} className="space-y-4">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {state?.error && <Notice tone="red">{state.error}</Notice>}
      <LinkResult state={state} />
      <label className={labelClass}>
        Name
        <input name="name" required maxLength={80} defaultValue={state?.error ? state.values?.name : ""} className={fieldClass} />
      </label>
      <label className={labelClass}>
        Work email
        <input name="email" type="email" required defaultValue={state?.error ? state.values?.email : ""} className={fieldClass} />
      </label>
      {adminLabel && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isAdmin" className="size-4" /> {adminLabel}
        </label>
      )}
      <Button>{submitLabel}</Button>
    </form>
  );
}

/** A small button that makes a new invite or reset link for one person and shows it in place. */
export function NewLinkButton({ action, hidden, label = "Send a new link" }: { action: Action; hidden: Record<string, string>; label?: string }) {
  const [state, run] = useActionState<LinkState, FormData>(action, undefined);
  if (state?.link) {
    return (
      <span className="block text-left text-[13px]">
        {state.emailed ? "Emailed. " : ""}
        <span className="select-all break-all font-mono">{state.link}</span>
      </span>
    );
  }
  return (
    <form action={run} className="contents">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Button variant="ghost" size="sm">{state?.error ?? label}</Button>
    </form>
  );
}
