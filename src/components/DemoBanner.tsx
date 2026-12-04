import { connection } from "next/server";

/** A strip across the top of every page on the demo site, so nobody mistakes it for the live one. */
export async function DemoBanner() {
  await connection(); // read the setting when the page is served, not when the app is built
  if (process.env.DEMO_MODE !== "1") return null;
  return (
    <div role="note" className="border-b border-line bg-warn-soft px-4 py-1.5 text-center text-[13px] text-ink">
      <strong className="font-semibold">Demo site.</strong> Everyone here is fictional sample data. Nothing you do here reaches the live site.
    </div>
  );
}
