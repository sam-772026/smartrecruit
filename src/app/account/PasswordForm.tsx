"use client";
import { useActionState } from "react";
import { changePassword, type FormState } from "@/app/staff-actions";
import { Button, Notice, fieldClass, labelClass } from "@/components/ui";

export function PasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(changePassword, undefined);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Notice tone="red">{state.error}</Notice>}
      {state?.ok && <Notice tone="green">{state.ok}</Notice>}
      <label className={labelClass}>
        Current password
        <input name="current" type="password" autoComplete="current-password" required className={fieldClass} />
      </label>
      <label className={labelClass}>
        New password
        <input name="next" type="password" autoComplete="new-password" required minLength={12} className={fieldClass} />
      </label>
      <label className={labelClass}>
        New password again
        <input name="repeat" type="password" autoComplete="new-password" required minLength={12} className={fieldClass} />
      </label>
      <Button>Save new password</Button>
    </form>
  );
}
