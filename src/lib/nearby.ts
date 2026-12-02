/**
 * "Jobs near me": order open shifts by straight-line distance from where the worker is.
 * Pure and shared by the browser (sorting happens on the phone, so a worker's live location never
 * leaves their device) and by tests.
 */
import { distanceKm } from "./matching";

export type LatLng = { lat: number; lng: number };

/** Radius choices offered on the map, in km. `null` means any distance. */
export const RADIUS_OPTIONS = [5, 10, 25, null] as const;
export type Radius = (typeof RADIUS_OPTIONS)[number];

export function withDistance<T extends LatLng>(items: T[], origin: LatLng): (T & { km: number })[] {
  return items.map((i) => ({ ...i, km: distanceKm(origin, i) }));
}

/** Nearest first; ties (same facility) keep their original order, which is soonest first. */
export function nearest<T extends LatLng>(items: T[], origin: LatLng, radiusKm: number | null = null): (T & { km: number })[] {
  return withDistance(items, origin)
    .map((i, idx) => ({ i, idx }))
    .filter(({ i }) => radiusKm === null || i.km <= radiusKm)
    .sort((a, b) => a.i.km - b.i.km || a.idx - b.idx)
    .map(({ i }) => i);
}

/** "350 m", "4.2 km", "18 km". */
export function fmtKm(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/** Group shifts at the same place so the map shows one pin per facility. */
export function groupByPlace<T extends LatLng & { facilityId: string }>(items: T[]): { facilityId: string; lat: number; lng: number; items: T[] }[] {
  const m = new Map<string, { facilityId: string; lat: number; lng: number; items: T[] }>();
  for (const i of items) {
    const g = m.get(i.facilityId) ?? { facilityId: i.facilityId, lat: i.lat, lng: i.lng, items: [] };
    g.items.push(i);
    m.set(i.facilityId, g);
  }
  return [...m.values()];
}

/** Rough check that a point is in or near Australia, to reject junk from geocoding or a browser. */
export function inAustralia(p: LatLng): boolean {
  return p.lat <= -9 && p.lat >= -44.5 && p.lng >= 112 && p.lng <= 154.5;
}

/** Accept a 4-digit postcode or a suburb name (letters, spaces, apostrophes, hyphens), nothing else. */
export function cleanPlaceQuery(q: string): string | null {
  const t = q.trim().replace(/\s+/g, " ");
  if (/^\d{4}$/.test(t)) return t;
  if (/^[A-Za-z][A-Za-z '\-.]{1,49}( (NSW|VIC|QLD|SA|WA|TAS|NT|ACT))?( \d{4})?$/i.test(t)) return t;
  return null;
}
