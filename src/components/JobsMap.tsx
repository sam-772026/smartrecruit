"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type { Map as LMap, LayerGroup } from "leaflet";
import type { LatLng } from "@/lib/nearby";

export type MapPlace = { facilityId: string; lat: number; lng: number; name: string; count: number; canTake: boolean };

/**
 * Leaflet map with OpenStreetMap tiles: free, no API key, nothing to sign up for.
 * One pin per facility (with the number of open shifts), the worker's point, and the search radius.
 */
export function JobsMap({ origin, places, radiusKm, selected, onSelect, tileUrl, attribution }: {
  origin: LatLng;
  places: MapPlace[];
  radiusKm: number | null;
  selected: string | null;
  onSelect: (facilityId: string) => void;
  tileUrl: string;
  attribution: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mod = await import("leaflet");
      if (cancelled || !el.current || map.current) return;
      L.current = mod;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const m = mod.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, zoomAnimation: !still, fadeAnimation: !still, markerZoomAnimation: !still });
      mod.control.zoom({ position: "bottomright" }).addTo(m);
      // Send only our origin as Referer (the site sets no-referrer by default); OSM's tile policy needs one.
      mod.tileLayer(tileUrl, { maxZoom: 18, attribution, referrerPolicy: "strict-origin-when-cross-origin" }).addTo(m);
      m.attributionControl.setPrefix(false);
      layer.current = mod.layerGroup().addTo(m);
      map.current = m;
      draw();
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin.lat, origin.lng, radiusKm, places, selected]);

  function draw() {
    const mod = L.current;
    const m = map.current;
    const g = layer.current;
    if (!mod || !m || !g) return;
    g.clearLayers();

    if (radiusKm) {
      mod.circle([origin.lat, origin.lng], { radius: radiusKm * 1000, className: "cm-map-radius", interactive: false }).addTo(g);
    }
    mod.marker([origin.lat, origin.lng], {
      icon: mod.divIcon({ className: "", html: '<span class="cm-map-me"></span>', iconSize: [18, 18], iconAnchor: [9, 9] }),
      keyboard: false,
      interactive: false,
      zIndexOffset: -100,
    }).addTo(g);

    for (const p of places) {
      const cls = `cm-map-pin${p.canTake ? "" : " cm-map-pin-muted"}${selected === p.facilityId ? " is-selected" : ""}`;
      mod.marker([p.lat, p.lng], {
        icon: mod.divIcon({ className: "", html: `<span class="${cls}">${p.count}</span>`, iconSize: [32, 32], iconAnchor: [16, 16] }),
        title: `${p.name}: ${p.count} open ${p.count === 1 ? "shift" : "shifts"}`,
        alt: p.name,
        riseOnHover: true,
      })
        .on("click keypress", () => onSelectRef.current(p.facilityId))
        .addTo(g);
    }

    const pts: [number, number][] = [[origin.lat, origin.lng], ...places.map((p) => [p.lat, p.lng] as [number, number])];
    if (radiusKm) {
      m.fitBounds(mod.latLng(origin.lat, origin.lng).toBounds(radiusKm * 2000), { padding: [12, 12] });
    } else if (pts.length > 1) {
      m.fitBounds(mod.latLngBounds(pts), { padding: [32, 32], maxZoom: 14 });
    } else {
      m.setView([origin.lat, origin.lng], 12);
    }
  }

  return <div ref={el} className="cm-map h-64 w-full overflow-hidden rounded-card border border-line bg-surface" role="region" aria-label="Map of open shifts near you" />;
}
