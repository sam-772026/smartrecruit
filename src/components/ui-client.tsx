"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass, type ButtonSize, type ButtonVariant } from "./button-class";

function Spinner() {
  return <span aria-hidden="true" className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" />;
}

/**
 * Button. Inside a <form> it shows a pending state while the server action runs and blocks a
 * second submit, so every form gets loading feedback without extra code.
 */
export function Button({ children, variant = "primary", size = "md", className = "", disabled, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  const { pending } = useFormStatus();
  const isSubmit = (rest.type ?? "submit") === "submit";
  const busy = pending && isSubmit;
  return (
    <button className={buttonClass(variant, size, className)} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy && <Spinner />}
      {children}
    </button>
  );
}

/**
 * A submit button that asks first. Opens a sheet (bottom sheet on phones, dialog on desktop)
 * with a summary, and only submits the surrounding form on confirm. Esc or Cancel closes it.
 */
export function ConfirmSubmit({ label, title, body, confirmLabel, variant = "primary", size = "md", className = "" }: { label: ReactNode; title: string; body?: ReactNode; confirmLabel: string; variant?: ButtonVariant; size?: ButtonSize; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <>
      <button type="button" className={buttonClass(variant, size, className)} onClick={() => setOpen(true)}>
        {label}
      </button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        aria-labelledby={titleId}
        className="m-0 mt-auto w-full max-w-none animate-sheet-in rounded-t-sheet border border-line bg-raised p-0 text-ink shadow-pop sm:m-auto sm:max-w-sm sm:rounded-sheet"
      >
        <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-line-strong sm:hidden" aria-hidden="true" />
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          {body && <div className="mt-2 text-sm text-muted">{body}</div>}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" className={buttonClass("secondary", "lg")} onClick={() => setOpen(false)}>Cancel</button>
            <ConfirmButton>{confirmLabel}</ConfirmButton>
          </div>
        </div>
      </dialog>
    </>
  );
}

function ConfirmButton({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={buttonClass("primary", "lg")} disabled={pending} aria-busy={pending || undefined}>
      {pending && <Spinner />}
      {children}
    </button>
  );
}
