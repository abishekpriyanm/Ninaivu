/**
 * geo — pure location helpers. No I/O, no state.
 *
 * Positions passed in here are used for one check and never stored
 * (AGENT.md: "No location history").
 */

export type LatLng = { lat: number; lng: number };

/** Anything with a centre and a radius in metres, e.g. a Place row. */
export type Circle = LatLng & { radiusM: number };

/** Mean Earth radius in metres (IUGG). */
export const EARTH_RADIUS_M = 6_371_008.8;

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance between two points, in metres (haversine). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** True when `point` is within `place.radiusM` metres of the place centre (boundary counts as inside). */
export function inside(point: LatLng, place: Circle): boolean {
  return distanceMeters(point, place) <= place.radiusM;
}
