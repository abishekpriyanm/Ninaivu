import { z } from "zod";
import { AppError } from "../errors";
import { distanceMeters, type LatLng } from "../geo";
import type { PlaceSearchResult } from "./index";

const NOMINATIM_ENDPOINT = "https://nominatim.openstreetmap.org/search";
const DEFAULT_USER_AGENT = "Ninaivu-hackathon-prototype";
const MIN_REQUEST_INTERVAL_MS = 1000;
const REQUEST_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const VIEWBOX_HALF_SPAN_M = 20_000; // ~40 km box centered on the family's home town
const METERS_PER_DEGREE_LAT = 111_320;

const nominatimItemSchema = z.object({
  place_id: z.union([z.number(), z.string()]).optional(),
  osm_type: z.string().optional(),
  osm_id: z.union([z.number(), z.string()]).optional(),
  lat: z.union([z.string(), z.number()]),
  lon: z.union([z.string(), z.number()]),
  name: z.string().optional(),
  display_name: z.string(),
});

const nominatimResponseSchema = z.array(nominatimItemSchema);

type CacheEntry = {
  results: PlaceSearchResult[];
  expiresAt: number;
};

type NominatimState = {
  cache: Map<string, CacheEntry>;
  queue: Promise<void>;
  lastRequestAt: number | null;
};

const globalForNominatim = globalThis as unknown as {
  __ninaivuNominatimState?: NominatimState;
};

function getState(): NominatimState {
  if (!globalForNominatim.__ninaivuNominatimState) {
    globalForNominatim.__ninaivuNominatimState = {
      cache: new Map<string, CacheEntry>(),
      queue: Promise.resolve(),
      lastRequestAt: null,
    };
  }
  return globalForNominatim.__ninaivuNominatimState;
}

/** Clears cached search results and queue timestamps (intended for Vitest isolation). */
export function resetNominatimStateForTesting(): void {
  globalForNominatim.__ninaivuNominatimState = {
    cache: new Map<string, CacheEntry>(),
    queue: Promise.resolve(),
    lastRequestAt: null,
  };
}

function getUserAgent(): string {
  const configured = process.env.NOMINATIM_USER_AGENT?.trim();
  return configured || DEFAULT_USER_AGENT;
}

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, " ");
}

function cacheKey(normalizedQuery: string, home: LatLng): string {
  return `${normalizedQuery}::${home.lat.toFixed(4)},${home.lng.toFixed(4)}`;
}

function readCache(key: string): PlaceSearchResult[] | null {
  const { cache } = getState();
  const entry = cache.get(key);
  if (!entry) return null;

  if (Date.now() >= entry.expiresAt) {
    cache.delete(key);
    return null;
  }

  // Refresh LRU recency order.
  cache.delete(key);
  cache.set(key, entry);
  return entry.results;
}

function writeCache(key: string, results: PlaceSearchResult[]): void {
  const { cache } = getState();
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, { results, expiresAt: Date.now() + CACHE_TTL_MS });
}

function buildViewbox(home: LatLng): string {
  const latDelta = VIEWBOX_HALF_SPAN_M / METERS_PER_DEGREE_LAT;
  const cosLat = Math.max(0.1, Math.cos((home.lat * Math.PI) / 180));
  const lngDelta = VIEWBOX_HALF_SPAN_M / (METERS_PER_DEGREE_LAT * cosLat);

  const minLng = Math.max(-180, home.lng - lngDelta);
  const maxLng = Math.min(180, home.lng + lngDelta);
  const minLat = Math.max(-90, home.lat - latDelta);
  const maxLat = Math.min(90, home.lat + latDelta);

  // Nominatim viewbox order: <left>,<top>,<right>,<bottom> (minLng,maxLat,maxLng,minLat).
  return `${minLng.toFixed(4)},${maxLat.toFixed(4)},${maxLng.toFixed(4)},${minLat.toFixed(4)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const state = getState();
  const run = state.queue.then(task, task);
  state.queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function fetchWithTimeout(url: string, userAgent: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      headers: {
        "User-Agent": userAgent,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new AppError(504, "PLACES_SEARCH_TIMEOUT", "Place search timed out. Please try again.");
    }
    if (process.env.NODE_ENV !== "test") {
      console.error("[places] Nominatim request failed:", err);
    }
    throw new AppError(502, "PLACES_SEARCH_FAILED", "Could not reach place search service.");
  } finally {
    clearTimeout(timer);
  }
}

function mapAndSortResults(raw: unknown, query: string, home: LatLng): PlaceSearchResult[] {
  const parsed = nominatimResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(502, "PLACES_SEARCH_FAILED", "Unexpected response from place search.");
  }

  const mapped: { result: PlaceSearchResult; distance: number }[] = [];

  for (let i = 0; i < parsed.data.length; i += 1) {
    const item = parsed.data[i];
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const shortName = item.name?.trim() || item.display_name.split(",")[0]?.trim() || query;
    const osmId =
      item.osm_type && item.osm_id != null
        ? `${item.osm_type}/${item.osm_id}`
        : `place/${item.place_id ?? `${lat},${lng}-${i}`}`;

    mapped.push({
      result: {
        name: shortName,
        displayName: item.display_name,
        lat,
        lng,
        osmId,
      },
      distance: distanceMeters(home, { lat, lng }),
    });
  }

  mapped.sort((a, b) => a.distance - b.distance);
  return mapped.map((entry) => entry.result);
}

/**
 * Searches OpenStreetMap Nominatim biased to `home`, enforcing:
 * - 24h LRU cache keyed by normalized query + family home
 * - process-wide queue spacing upstream requests >= 1 s apart
 * - 8 s abort timeout and identifying User-Agent
 * - results sorted nearest to `home` first
 */
export async function searchNominatim(query: string, home: LatLng): Promise<PlaceSearchResult[]> {
  const normalized = normalizeQuery(query);
  if (!normalized) return [];

  const key = cacheKey(normalized, home);
  const cached = readCache(key);
  if (cached) return cached;

  return enqueue(async () => {
    const rechecked = readCache(key);
    if (rechecked) return rechecked;

    const state = getState();
    if (state.lastRequestAt !== null) {
      const elapsed = Date.now() - state.lastRequestAt;
      if (elapsed < MIN_REQUEST_INTERVAL_MS) {
        await sleep(MIN_REQUEST_INTERVAL_MS - elapsed);
      }
    }

    const params = new URLSearchParams({
      format: "jsonv2",
      q: normalized,
      countrycodes: "in",
      viewbox: buildViewbox(home),
      bounded: "0",
      limit: "5",
    });

    const url = `${NOMINATIM_ENDPOINT}?${params.toString()}`;
    let res: Response;
    try {
      res = await fetchWithTimeout(url, getUserAgent());
    } finally {
      state.lastRequestAt = Date.now();
    }

    if (!res.ok) {
      throw new AppError(502, "PLACES_SEARCH_FAILED", `Place search returned status ${res.status}.`);
    }

    const json: unknown = await res.json();
    const results = mapAndSortResults(json, query.trim(), home);
    writeCache(key, results);
    return results;
  });
}
