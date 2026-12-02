"use client";
import { useActionState } from "react";
import { addStaff, resetStaffPassword, type FormState } from "@/app/staff-actions";
import { Button, ConfirmSubmit, Notice, fieldClass, labelClass } from "@/components/ui";

function TempPassword({ state }: { state: FormState }) {
  if (!state?.password) return null;
  return (
    <div className="rounded-card border border-line bg-surface p-4 text-sm">
      <p className="font-medium">{state.ok}</p>
      <p className="mt-2">Temporary password for {state.forName}:</p>
      <p className="my-2 select-all font-mono text-lg tracking-wide">{state.password}</p>
      <p className="text-muted">Give it to them in person or by phone, not in the same email as their sign-in address. It is shown only once; they choose their own password when they first sign in.</p>
    </div>
  );
}

export function AddStaffForm() {
  const [state, action] = useActionState<FormState, FormData>(addStaff, undefined);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Notice tone="red">{state.error}</Notice>}
      <TempPassword state={state} />
      <label className={labelClass}>
        Name
        <input name="name" required maxLength={80} defaultValue={state?.error ? state.name : ""} className={fieldClass} />
      </label>
      <label className={labelClass}>
        Work email
        <input name="email" type="email" required defaultValue={state?.error ? state.email : ""} className={fieldClass} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isAdmin" className="size-4" /> Admin (can manage staff accounts and read the activity log)
      </label>
      <Button>Add and make a temporary password</Button>
    </form>
  );
}

export function ResetPasswordButton({ staffId, name }: { staffId: string; name: string }) {
  const [state, action] = useActionState<FormState, FormData>(resetStaffPassword, undefined);
  return (
    <form action={action} className="contents">
      <input type="hidden" name="staffId" value={staffId} />
      {state?.password ? (
        <span className="text-left text-sm">New password for {name}: <span className="select-all font-mono font-medium">{state.password}</span></span>
      ) : (
        <ConfirmSubmit label={state?.error ?? "Reset password"} variant="ghost" size="sm" title={`Reset ${name}'s password?`} body="They are signed out everywhere and need the new temporary password, shown here once, to sign in again." confirmLabel="Reset" />
      )}
    </form>
  );
}
