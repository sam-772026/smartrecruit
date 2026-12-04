import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/compliance";
import { SKILL_LABELS } from "@/lib/matching";
import { sydneyAt } from "@/lib/time";
import { Button, Card, fieldClass, textareaClass } from "@/components/ui";
import { DEFAULT_URGENT_RADIUS_KM, URGENT_RADIUS_OPTIONS } from "@/lib/shift-alerts";
import { postShift } from "@/app/actions";

const LANGUAGES = ["Arabic", "Cantonese", "Greek", "Hindi", "Italian", "Korean", "Mandarin", "Punjabi", "Tagalog", "Vietnamese"];

export default async function NewShift() {
  const s = await requireSession("facility");
  const f = await db.facility.findUniqueOrThrow({ where: { id: s.id } });
  const roles = f.setting === "NDIS" ? (["DISABILITY_SUPPORT"] as const) : (["PERSONAL_CARE", "DISABILITY_SUPPORT"] as const);
  const tomorrow = sydneyAt(new Date(), 1, 12).toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
  const field = fieldClass;
  if (f.status !== "APPROVED") {
    return (
      <Card className="mx-auto max-w-2xl">
        <h1 className="mb-1 text-[22px] font-semibold tracking-tight">Post a shift</h1>
        <p className="text-sm text-muted">You can post shifts once our team has approved your facility. We&apos;ll email you as soon as that&apos;s done.</p>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-2xl">
      <h1 className="mb-1 text-[22px] font-semibold tracking-tight">Post a shift</h1>
      <p className="mb-4 text-sm text-muted">Only workers whose checks are current for this shift will be shown to you.</p>
      <form action={postShift} className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium sm:col-span-2">
          Role
          <select name="role" className={field}>
            {roles.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Date
          <input type="date" name="date" defaultValue={tomorrow} required className={field} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm font-medium">
            Start
            <input type="time" name="start" defaultValue="07:00" required className={field} />
          </label>
          <label className="text-sm font-medium">
            End
            <input type="time" name="end" defaultValue="15:00" required className={field} />
          </label>
        </div>
        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-medium">Skills needed</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {Object.entries(SKILL_LABELS).map(([k, v]) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="skills" value={k} /> {v}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="text-sm font-medium">
          Preferred language (optional)
          <select name="language" className={field}>
            <option value="">No preference</option>
            {LANGUAGES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <span className="mt-1 block text-xs font-normal text-muted">Ranks speakers higher. Never filters anyone out.</span>
        </label>
        <label className="text-sm font-medium">
          Base hourly rate ($)
          <input type="number" step="0.01" name="rate" defaultValue={f.setting === "NDIS" ? "41.20" : "38.50"} className={field} />
        </label>
        <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
          <input type="checkbox" name="children" /> Involves working with children (requires a WWCC)
        </label>
        <label className="text-sm font-medium sm:col-span-2">
          Notes for the worker
          <textarea name="notes" rows={2} className={textareaClass} placeholder="Wing, parking, who to ask for" />
        </label>
        <fieldset className="rounded-control border border-line p-3 sm:col-span-2">
          <legend className="px-1 text-sm font-medium">Urgent fill</legend>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="urgent" className="mt-0.5" />
            <span>
              Alert every cleared worker nearby now. The first to accept is booked.
              <span className="block text-xs text-muted">For last-minute gaps. Otherwise nearby workers get a normal alert and you pick from the shortlist.</span>
            </span>
          </label>
          <label className="mt-3 block text-sm font-medium">
            Alert workers within
            <select name="radius" defaultValue={String(DEFAULT_URGENT_RADIUS_KM)} className={field}>
              {URGENT_RADIUS_OPTIONS.map((km) => <option key={km} value={km}>{km} km</option>)}
            </select>
          </label>
        </fieldset>
        <div className="sm:col-span-2">
          <Button type="submit">Post and see matches</Button>
        </div>
      </form>
    </Card>
  );
}
