export function Flash({ tone, children }: { tone: "green" | "red"; children: React.ReactNode }) {
  const c = tone === "green" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900";
  return <div className={`rounded-lg border px-3 py-2 text-sm ${c}`}>{children}</div>;
}

export const field = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";
