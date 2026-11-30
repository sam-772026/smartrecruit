export const TZ = "Australia/Sydney";

function offsetMs(d: Date): number {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(d);
  const n = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - Math.floor(d.getTime() / 1000) * 1000;
}

/** The instant that is `hour`:`minute` Sydney time, `dayOffset` days after the Sydney date of `base`. */
export function sydneyAt(base: Date, dayOffset: number, hour: number, minute = 0): Date {
  const local = new Date(base.getTime() + offsetMs(base));
  const wall = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + dayOffset, hour, minute);
  const guess = new Date(wall - offsetMs(new Date(wall)));
  return new Date(wall - offsetMs(guess));
}

/** Parse a datetime-local value ("2026-12-08T07:00") as Sydney time. */
export function parseSydneyLocal(v: string): Date {
  const [date, time] = v.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  const guess = new Date(wall - offsetMs(new Date(wall)));
  return new Date(wall - offsetMs(guess));
}

export const fmtDate = (d: Date) => d.toLocaleDateString("en-AU", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
export const fmtTime = (d: Date) => d.toLocaleTimeString("en-AU", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
export const fmtShift = (a: Date, b: Date) => `${fmtDate(a)}, ${fmtTime(a)} to ${fmtTime(b)}`;
export const fmtDay = (d: Date) => d.toLocaleDateString("en-AU", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
export const daysUntil = (d: Date, now = new Date()) => Math.ceil((d.getTime() - now.getTime()) / 86_400_000);
