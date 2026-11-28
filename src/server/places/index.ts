import { z } from "zod";
import { prisma } from "../db";
import { NotFoundError } from "../errors";
import { matchFamilyPlace } from "./match";
import { resetNominatimStateForTesting, searchNominatim } from "./nominatim";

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

const PLACE_SELECT = {
  id: true,
  familyId: true,
  name: true,
  lat: true,
  lng: true,
  radiusM: true,
} as const;

export { resetNominatimStateForTesting as _resetPlacesStateForTesting };

/** The family's saved places, by name. */
export async function list(familyId: string): Promise<PlaceView[]> {
  return prisma.place.findMany({
    where: { familyId },
    select: PLACE_SELECT,
    orderBy: { name: "asc" },
  });
}

/** Nominatim search biased to the family's home town. Cached; at most 1 upstream request per second. */
export async function search(familyId: string, query: string): Promise<PlaceSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const family = await prisma.family.findUnique({
    where: { id: familyId },
    select: { homeLat: true, homeLng: true },
  });
  if (!family) throw new NotFoundError("Family");

  return searchNominatim(trimmed, { lat: family.homeLat, lng: family.homeLng });
}

/** Family places by name first (case/diacritics/transliteration-tolerant); otherwise Nominatim candidates near home. */
export async function resolve(familyId: string, placeQuery: string): Promise<PlaceResolution> {
  const trimmed = placeQuery.trim();
  if (!trimmed) return { kind: "none" };

  const familyPlaces = await list(familyId);
  const matched = matchFamilyPlace(familyPlaces, trimmed);
  if (matched) return { kind: "family", place: matched };

  const candidates = await search(familyId, trimmed);
  if (candidates.length === 0) return { kind: "none" };
  return { kind: "candidates", candidates };
}

/** Saves a Family place (upserting by family + name). Radius is validated to 250 m – 2 km (default 1000 m). */
export async function save(familyId: string, place: NewPlace): Promise<PlaceView> {
  const parsed = newPlaceSchema.parse(place);

  return prisma.$transaction(async (tx) => {
    const family = await tx.family.findUnique({
      where: { id: familyId },
      select: { id: true },
    });
    if (!family) throw new NotFoundError("Family");

    const existing = await tx.place.findFirst({
      where: {
        familyId,
        name: { equals: parsed.name, mode: "insensitive" },
      },
      select: { id: true },
    });

    if (existing) {
      return tx.place.update({
        where: { id: existing.id },
        data: {
          name: parsed.name,
          lat: parsed.lat,
          lng: parsed.lng,
          radiusM: parsed.radiusM,
        },
        select: PLACE_SELECT,
      });
    }

    return tx.place.create({
      data: {
        familyId,
        name: parsed.name,
        lat: parsed.lat,
        lng: parsed.lng,
        radiusM: parsed.radiusM,
      },
      select: PLACE_SELECT,
    });
  });
}
