"use client";
import { useActionState } from "react";
import type { LinkState } from "@/app/facility-auth-actions";
import { addFacility } from "@/app/rto/accounts-actions";
import { LinkResult } from "@/components/LinkForms";
import { Button, Notice, fieldClass, labelClass } from "@/components/ui";

export function AddFacilityForm({ settings }: { settings: [string, string][] }) {
  const [state, run] = useActionState<LinkState, FormData>(addFacility, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={run} className="space-y-4">
      {state?.error && <Notice tone="red">{state.error}</Notice>}
      <LinkResult state={state} />
      <label className={labelClass}>
        Facility name
        <input name="org" required maxLength={120} defaultValue={v.org} className={fieldClass} />
      </label>
      <label className={labelClass}>
        Kind of care
        <select name="setting" required defaultValue={v.setting ?? ""} className={fieldClass}>
          <option value="" disabled>Choose one</option>
          {settings.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className={labelClass}>
        Suburb or postcode
        <input name="suburb" required maxLength={80} defaultValue={v.suburb} className={fieldClass} />
      </label>
      <label className={labelClass}>
        Contact name
        <input name="name" required maxLength={80} defaultValue={v.name} className={fieldClass} />
      </label>
      <label className={labelClass}>
        Contact work email
        <input name="email" type="email" required defaultValue={v.email} className={fieldClass} />
      </label>
      <Button className="w-full">Add and send invite link</Button>
    </form>
  );
}
