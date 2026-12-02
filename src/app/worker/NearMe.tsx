"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { RADIUS_OPTIONS, fmtKm, groupByPlace, inAustralia, nearest, type LatLng, type Radius } from "@/lib/nearby";
import { distanceKm } from "@/lib/matching";
import { buttonClass } from "@/components/button-class";

const inputClass = "block h-10 w-full min-w-0 rounded-control border border-line-strong bg-raised px-3 text-base text-ink transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:text-sm";

const JobsMap = dynamic(() => import("@/components/JobsMap").then((m) => m.JobsMap), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse rounded-card border border-line bg-surface" aria-hidden="true" />,
});

export type NearItem = { id: string; facilityId: string; name: string; lat: number; lng: number; canTake: boolean };
type Origin = LatLng & { label: string; source: "home" | "device" | "search" };

const OriginCtx = createContext<LatLng | null>(null);
const DEVICE_KEY = "cm-near-device";

/** "1.2 km" from wherever the worker has chosen. Used inside shift cards. */
export function DistanceTag({ lat, lng }: LatLng) {
  const o = useContext(OriginCtx);
  if (!o) return null;
  return <span className="tabular font-medium text-ink">{fmtKm(distanceKm(o, { lat, lng }))}</span>;
}

/**
 * Jobs near me. Starts from the suburb on the worker's profile; they can use their phone's location
 * or type a postcode or suburb. Location stays in the browser: sorting happens here, nothing is saved.
 */
export function NearMe({ items, cards, home, tileUrl, attribution }: {
  items: NearItem[];
  cards: Record<string, ReactNode>;
  home: Origin;
  tileUrl: string;
  attribution: string;
}) {
  const [origin, setOrigin] = useState<Origin>(home);
  const [radius, setRadius] = useState<Radius>(25);
  const [selected, setSelected] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [q, setQ] = useState("");
  const [looking, setLooking] = useState(false);

  const locate = useCallback((quiet = false) => {
    if (!("geolocation" in navigator)) {
      if (!quiet) setMsg("This browser can't share your location. Type a postcode or suburb instead.");
      return;
    }
    setLocating(true);
    setMsg(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        const pt = { lat: p.coords.latitude, lng: p.coords.longitude };
        if (!inAustralia(pt)) {
          setMsg("Your location looks to be outside Australia, so we're using your suburb.");
          return;
        }
        setOrigin({ ...pt, label: "Your location", source: "device" });
        setSelected(null);
        try { localStorage.setItem(DEVICE_KEY, "1"); } catch {}
      },
      (e) => {
        setLocating(false);
        try { localStorage.removeItem(DEVICE_KEY); } catch {}
        if (!quiet) setMsg(e.code === e.PERMISSION_DENIED ? "Location is turned off for this site. Type a postcode or suburb instead." : "We couldn't get your location. Type a postcode or suburb instead.");
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  }, []);

  // Only ask the phone again if the worker said yes before; never prompt on first visit.
  useEffect(() => {
    try { if (localStorage.getItem(DEVICE_KEY) === "1") locate(true); } catch {}
  }, [locate]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setLooking(true);
    setMsg(null);
    try {
      const r = await fetch(`/api/geocode?q=${encodeURIComponent(q.trim())}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "We couldn't find that place");
      setOrigin({ lat: j.lat, lng: j.lng, label: j.label, source: "search" });
      setSelected(null);
      setEditing(false);
      setQ("");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "We couldn't find that place");
    } finally {
      setLooking(false);
    }
  }

  const sorted = useMemo(() => nearest(items, origin, radius), [items, origin, radius]);
  const places = useMemo(
    () => groupByPlace(sorted).map((g) => ({ facilityId: g.facilityId, lat: g.lat, lng: g.lng, name: g.items[0].name, count: g.items.length, canTake: g.items.some((i) => i.canTake) })),
    [sorted],
  );
  const shown = selected ? sorted.filter((i) => i.facilityId === selected) : sorted;
  const canTake = shown.filter((i) => i.canTake);
  const notYet = shown.filter((i) => !i.canTake);
  const outside = items.length - sorted.length;

  return (
    <OriginCtx.Provider value={origin}>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Icon name="pin" size={16} className="shrink-0 text-accent-ink" />
          <p className="min-w-0 flex-1 truncate text-[15px]">
            <span className="text-muted">Near </span>
            <span className="font-semibold">{origin.label}</span>
          </p>
          <button type="button" onClick={() => locate()} disabled={locating} className="inline-flex h-10 items-center gap-1.5 rounded-control px-2.5 text-[13px] font-medium text-accent-ink hover:bg-surface disabled:opacity-60" aria-label="Use my current location">
            <Icon name="locate" size={18} className={locating ? "animate-spin" : ""} />
            {locating ? "Finding you" : "Use my location"}
          </button>
        </div>

        {editing ? (
          <form onSubmit={search} className="flex gap-2">
            <label htmlFor="near-q" className="sr-only">Postcode or suburb</label>
            <input id="near-q" autoFocus value={q} onChange={(e) => setQ(e.target.value)} inputMode="text" autoComplete="postal-code" placeholder="Postcode or suburb, e.g. 2150" className={`${inputClass} flex-1`} maxLength={60} />
            <button type="submit" disabled={looking} className={buttonClass("primary", "md", "shrink-0")}>{looking ? "Finding" : "Go"}</button>
            <button type="button" onClick={() => { setEditing(false); setMsg(null); }} className={buttonClass("ghost", "md", "shrink-0 px-2 text-muted")}>Cancel</button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
            <button type="button" onClick={() => setEditing(true)} className="font-medium text-accent-ink hover:underline">Change postcode or suburb</button>
            {origin.source !== "home" && (
              <button type="button" onClick={() => { setOrigin(home); setSelected(null); try { localStorage.removeItem(DEVICE_KEY); } catch {} }} className="text-muted hover:underline">Back to {home.label}</button>
            )}
          </div>
        )}
        {msg && <p role="status" className="text-[13px] text-warn">{msg}</p>}

        <div role="radiogroup" aria-label="How far" className="flex gap-1.5">
          {RADIUS_OPTIONS.map((r) => (
            <button key={String(r)} type="button" role="radio" aria-checked={radius === r} onClick={() => { setRadius(r); setSelected(null); }}
              className={`h-8 rounded-full border px-3 text-[13px] font-medium transition-colors ${radius === r ? "border-accent bg-accent-soft text-accent-ink" : "border-line text-muted hover:bg-surface"}`}>
              {r === null ? "Any distance" : `${r} km`}
            </button>
          ))}
        </div>

        <JobsMap origin={origin} places={places} radiusKm={radius} selected={selected} onSelect={(id) => setSelected((s) => (s === id ? null : id))} tileUrl={tileUrl} attribution={attribution} />

        <div className="flex items-baseline justify-between gap-3 pt-1">
          <h2 className="text-[13px] font-semibold text-muted" aria-live="polite">
            {selected
              ? `${shown.length} at ${shown[0]?.name ?? "this place"}`
              : sorted.length === 0
                ? "No open shifts in this area"
                : `${sorted.length} open ${sorted.length === 1 ? "shift" : "shifts"}, nearest first`}
          </h2>
          {selected && <button type="button" onClick={() => setSelected(null)} className="text-[13px] font-medium text-accent-ink hover:underline">Show all</button>}
        </div>

        {sorted.length === 0 && (
          <div className="rounded-card border border-line bg-raised p-4 text-center text-sm text-muted">
            {outside > 0 ? (
              <>
                {outside} {outside === 1 ? "shift is" : "shifts are"} further away.{" "}
                <button type="button" onClick={() => setRadius(null)} className="font-medium text-accent-ink hover:underline">Show any distance</button>
              </>
            ) : (
              "No open shifts right now. We'll let you know when one comes up."
            )}
          </div>
        )}

        <div className="space-y-3">
          {canTake.map((i) => <div key={i.id}>{cards[i.id]}</div>)}
        </div>
        {notYet.length > 0 && (
          <section className="space-y-2">
            <h3 className="pt-2 text-[13px] font-semibold text-muted">You can&apos;t take these yet</h3>
            {notYet.map((i) => <div key={i.id}>{cards[i.id]}</div>)}
          </section>
        )}
      </div>
    </OriginCtx.Provider>
  );
}
