import { describe, expect, it } from "vitest";
import { EARTH_RADIUS_M, distanceMeters, inside } from "./index";

// Pudupet, Chennai — the seeded demo place.
const pudupet = { lat: 13.0713, lng: 80.2667, radiusM: 1000 };

/** A point `meters` due north of `p`. */
function north(p: { lat: number; lng: number }, meters: number) {
  return { lat: p.lat + (meters / EARTH_RADIUS_M) * (180 / Math.PI), lng: p.lng };
}

describe("geo.distanceMeters", () => {
  it("is zero for the same point", () => {
    expect(distanceMeters(pudupet, pudupet)).toBe(0);
  });

  it("matches a known distance (Chennai Central → Pudupet ≈ 1.5 km)", () => {
    const central = { lat: 13.0827, lng: 80.2752 };
    const d = distanceMeters(central, pudupet);
    expect(d).toBeGreaterThan(1400);
    expect(d).toBeLessThan(1700);
  });

  it("is symmetric", () => {
    const other = { lat: 13.05, lng: 80.25 };
    expect(distanceMeters(pudupet, other)).toBeCloseTo(distanceMeters(other, pudupet), 6);
  });
});

describe("geo.inside (1 km radius)", () => {
  it("counts a point 999 m away as inside", () => {
    expect(inside(north(pudupet, 999), pudupet)).toBe(true);
  });

  it("treats the boundary itself as inside (1 mm in → inside, 1 mm out → outside)", () => {
    expect(distanceMeters(north(pudupet, 1000), pudupet)).toBeCloseTo(1000, 3);
    expect(inside(north(pudupet, 999.999), pudupet)).toBe(true);
    expect(inside(north(pudupet, 1000.001), pudupet)).toBe(false);
  });

  it("counts a point 1001 m away as outside", () => {
    expect(inside(north(pudupet, 1001), pudupet)).toBe(false);
  });

  it("counts the centre as inside", () => {
    expect(inside(pudupet, pudupet)).toBe(true);
  });
});
