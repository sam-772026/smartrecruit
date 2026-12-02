import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { cleanPlaceQuery, inAustralia } from "@/lib/nearby";

/**
 * Postcode or suburb → map point, for workers who don't share their device location.
 * Uses OpenStreetMap's free Nominatim service (no key). Its usage policy asks for at most one request
 * a second and a cache, so lookups are cached in memory and spaced out. GEOCODE_URL can point at a
 * self-hosted Nominatim later. Only the typed place goes out, never who asked.
 */
const BASE = process.env.GEOCODE_URL || "https://nominatim.openstreetmap.org";
const cache = new Map<string, { lat: number; lng: number; label: string } | null>();
let nextSlot = 0;

export async function GET(req: Request) {
  const s = await getSession();
  if (!s || s.kind !== "worker") return NextResponse.json({ error: "Sign in as a worker" }, { status: 401 });

  const q = cleanPlaceQuery(new URL(req.url).searchParams.get("q") ?? "");
  if (!q) return NextResponse.json({ error: "Type a postcode or suburb" }, { status: 400 });
  const key = q.toLowerCase();
  if (cache.has(key)) return reply(cache.get(key)!);

  const wait = Math.max(0, nextSlot - Date.now());
  nextSlot = Math.max(nextSlot, Date.now()) + 1100;
  if (wait) await new Promise((r) => setTimeout(r, wait));

  const params = new URLSearchParams({ format: "jsonv2", countrycodes: "au", limit: "1", addressdetails: "1" });
  if (/^\d{4}$/.test(q)) params.set("postalcode", q);
  else params.set("q", `${q}, Australia`);

  try {
    const r = await fetch(`${BASE}/search?${params}`, {
      headers: { "User-Agent": `CareMatch/1.0 (+${process.env.APP_URL || "https://carematch.example"})`, "Accept-Language": "en-AU" },
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return NextResponse.json({ error: "Place lookup is busy. Try again in a moment." }, { status: 502 });
    const rows = (await r.json()) as { lat: string; lon: string; display_name: string; address?: Record<string, string> }[];
    const row = rows[0];
    const hit = row ? { lat: Number(row.lat), lng: Number(row.lon), label: shortLabel(row, q) } : null;
    const ok = hit && inAustralia(hit) ? hit : null;
    if (cache.size > 2000) cache.clear();
    cache.set(key, ok);
    return reply(ok);
  } catch {
    return NextResponse.json({ error: "Place lookup didn't respond. Try again in a moment." }, { status: 502 });
  }
}

function reply(hit: { lat: number; lng: number; label: string } | null) {
  if (!hit) return NextResponse.json({ error: "We couldn't find that place in Australia" }, { status: 404 });
  return NextResponse.json(hit, { headers: { "Cache-Control": "private, max-age=86400" } });
}

function shortLabel(row: { display_name: string; address?: Record<string, string> }, q: string): string {
  const a = row.address ?? {};
  const place = a.suburb || a.town || a.city || a.village || a.hamlet || row.display_name.split(",")[0];
  const pc = a.postcode && a.postcode !== place ? ` ${a.postcode}` : /^\d{4}$/.test(q) ? ` ${q}` : "";
  return `${place}${pc}`;
}
