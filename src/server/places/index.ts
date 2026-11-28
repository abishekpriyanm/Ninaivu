import { z } from "zod";
import { prisma } from "../db";

/**
 * places — Family places, place resolution, and OpenStreetMap Nominatim search.
 * Nominatim is called only from here (via GET /api/places/search): cached, at most 1 request/second,
 * identifying User-Agent from NOMINATIM_USER_AGENT, results biased to the family's home town (viewbox),
 * countrycodes=in. Attribution "© OpenStreetMap contributors" is shown on the map.
 */

export const RADIUS_MIN_M = 250;
export const RADIUS_MAX_M = 2000;
export const RADIUS_DEFAULT_M = 1000;

export const radiusSchema = z.number().int().min(RADIUS_MIN_M).max(RADIUS_MAX_M);

/** Body of POST /api/places. */
export const newPlaceSchema = z.object({
  name: z.string().trim().min(1).max(100),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusM: radiusSchema.default(RADIUS_DEFAULT_M),
});

export type NewPlace = z.input<typeof newPlaceSchema>;

export type PlaceView = {
  id: string;
  familyId: string;
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
};

/** One Nominatim hit, trimmed to what the UI needs. */
export type PlaceSearchResult = {
  /** Short name, e.g. "Pudupet" */
  name: string;
  /** Full display name from Nominatim, e.g. "Pudupet, Chennai, Tamil Nadu, India" */
  displayName: string;
  lat: number;
  lng: number;
  /** e.g. "node/123456" — stable key for lists */
  osmId: string;
};

/** Outcome of turning a spoken/typed place name into a place. */
export type PlaceResolution =
  | { kind: "family"; place: PlaceView }
  | { kind: "candidates"; candidates: PlaceSearchResult[] }
  | { kind: "none" };

/** The family's saved places, by name. */
export async function list(familyId: string): Promise<PlaceView[]> {
  return prisma.place.findMany({
    where: { familyId },
    select: { id: true, familyId: true, name: true, lat: true, lng: true, radiusM: true },
    orderBy: { name: "asc" },
  });
}

/** Nominatim search biased to the family's home town. Cached; at most 1 upstream request per second. */
export async function search(familyId: string, query: string): Promise<PlaceSearchResult[]> {
  void familyId;
  void query;
  throw new Error("not implemented");
}

/** Family places by name first (case/diacritics-insensitive); otherwise Nominatim candidates near home. */
export async function resolve(familyId: string, placeQuery: string): Promise<PlaceResolution> {
  void familyId;
  void placeQuery;
  throw new Error("not implemented");
}

/** Saves a Family place. Radius is clamped by `newPlaceSchema` to 250 m – 2 km. */
export async function save(familyId: string, place: NewPlace): Promise<PlaceView> {
  void familyId;
  void place;
  throw new Error("not implemented");
}
