"use client";
import { useActionState } from "react";
import { signInStaff, type FormState } from "@/app/staff-actions";
import { Button, Notice, fieldClass, labelClass } from "@/components/ui";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState<FormState, FormData>(signInStaff, undefined);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Notice tone="red">{state.error}</Notice>}
      <input type="hidden" name="next" value={next} />
      <label className={labelClass}>
        Email
        <input name="email" type="email" autoComplete="username" required autoFocus defaultValue={state?.email} className={fieldClass} />
      </label>
      <label className={labelClass}>
        Password
        <input name="password" type="password" autoComplete="current-password" required className={fieldClass} />
      </label>
      <Button className="w-full">Sign in</Button>
    </form>
  );
}
