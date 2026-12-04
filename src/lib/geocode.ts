import "server-only";
import { cleanPlaceQuery, inAustralia } from "./nearby";

/**
 * Postcode or suburb → map point, using OpenStreetMap's free Nominatim service (no key). Its usage
 * policy asks for at most one request a second and a cache, so lookups are cached in memory and
 * spaced out. GEOCODE_URL can point at a self-hosted Nominatim later. Only the typed place goes out.
 */
const BASE = process.env.GEOCODE_URL || "https://nominatim.openstreetmap.org";
const cache = new Map<string, Place | null>();
let nextSlot = 0;

export type Place = { lat: number; lng: number; label: string };
export class PlaceLookupError extends Error {}

/** The place, null when there's no such place in Australia, or PlaceLookupError when the service is down. */
export async function lookupPlace(raw: string): Promise<Place | null> {
  const q = cleanPlaceQuery(raw);
  if (!q) return null;
  const key = q.toLowerCase();
  if (cache.has(key)) return cache.get(key)!;

  const wait = Math.max(0, nextSlot - Date.now());
  nextSlot = Math.max(nextSlot, Date.now()) + 1100;
  if (wait) await new Promise((r) => setTimeout(r, wait));

  const params = new URLSearchParams({ format: "jsonv2", countrycodes: "au", limit: "1", addressdetails: "1" });
  if (/^\d{4}$/.test(q)) params.set("postalcode", q);
  else params.set("q", `${q}, Australia`);

  let r: Response;
  try {
    r = await fetch(`${BASE}/search?${params}`, {
      headers: { "User-Agent": `CareMatch/1.0 (+${process.env.APP_URL || "https://carematch.example"})`, "Accept-Language": "en-AU" },
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    throw new PlaceLookupError("Place lookup didn't respond. Try again in a moment.");
  }
  if (!r.ok) throw new PlaceLookupError("Place lookup is busy. Try again in a moment.");
  const rows = (await r.json()) as { lat: string; lon: string; display_name: string; address?: Record<string, string> }[];
  const row = rows[0];
  const hit = row ? { lat: Number(row.lat), lng: Number(row.lon), label: shortLabel(row, q) } : null;
  const ok = hit && inAustralia(hit) ? hit : null;
  if (cache.size > 2000) cache.clear();
  cache.set(key, ok);
  return ok;
}

/** For saving a place someone typed: never fails, falls back to the campus when it can't be found. */
export async function placeOrCampus(raw: string): Promise<{ lat: number; lng: number; found: boolean }> {
  try {
    const p = await lookupPlace(raw);
    if (p) return { lat: p.lat, lng: p.lng, found: true };
  } catch { /* fall through */ }
  return { ...CAMPUS, found: false };
}

/** Where people and places go on the map until we know better (the campus, Western Sydney). */
export const CAMPUS = { lat: -33.815, lng: 151.0 };

function shortLabel(row: { display_name: string; address?: Record<string, string> }, q: string): string {
  const a = row.address ?? {};
  const place = a.suburb || a.town || a.city || a.village || a.hamlet || row.display_name.split(",")[0];
  const pc = a.postcode && a.postcode !== place ? ` ${a.postcode}` : /^\d{4}$/.test(q) ? ` ${q}` : "";
  return `${place}${pc}`;
}
