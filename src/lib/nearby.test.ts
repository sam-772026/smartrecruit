import { describe, expect, it } from "vitest";
import { cleanPlaceQuery, fmtKm, groupByPlace, inAustralia, nearest } from "./nearby";

const parramatta = { lat: -33.815, lng: 151.0 };
const shifts = [
  { id: "penrith", facilityId: "r", lat: -33.75, lng: 150.69 },
  { id: "westmead-1", facilityId: "w", lat: -33.806, lng: 150.988 },
  { id: "parra", facilityId: "b", lat: -33.815, lng: 151.0 },
  { id: "westmead-2", facilityId: "w", lat: -33.806, lng: 150.988 },
];

describe("jobs near me", () => {
  it("orders shifts nearest first and keeps soonest-first order at the same place", () => {
    expect(nearest(shifts, parramatta).map((s) => s.id)).toEqual(["parra", "westmead-1", "westmead-2", "penrith"]);
  });

  it("drops shifts outside the radius", () => {
    const r = nearest(shifts, parramatta, 10);
    expect(r.map((s) => s.id)).toEqual(["parra", "westmead-1", "westmead-2"]);
    expect(r[1].km).toBeGreaterThan(1);
    expect(r[1].km).toBeLessThan(2);
  });

  it("formats distances for people", () => {
    expect(fmtKm(0)).toBe("50 m");
    expect(fmtKm(0.34)).toBe("350 m");
    expect(fmtKm(4.21)).toBe("4.2 km");
    expect(fmtKm(18.4)).toBe("18 km");
  });

  it("puts shifts at one facility under one pin", () => {
    const g = groupByPlace(shifts);
    expect(g).toHaveLength(3);
    expect(g.find((x) => x.facilityId === "w")!.items).toHaveLength(2);
  });

  it("only accepts places in Australia", () => {
    expect(inAustralia(parramatta)).toBe(true);
    expect(inAustralia({ lat: 51.5, lng: -0.1 })).toBe(false);
  });

  it("only sends postcodes or suburb names to the place lookup", () => {
    expect(cleanPlaceQuery(" 2150 ")).toBe("2150");
    expect(cleanPlaceQuery("Harris  Park")).toBe("Harris Park");
    expect(cleanPlaceQuery("St Marys NSW 2760")).toBe("St Marys NSW 2760");
    expect(cleanPlaceQuery("O'Connor")).toBe("O'Connor");
    expect(cleanPlaceQuery("123 Fake St")).toBeNull();
    expect(cleanPlaceQuery("a")).toBeNull();
    expect(cleanPlaceQuery("<script>")).toBeNull();
  });
});
