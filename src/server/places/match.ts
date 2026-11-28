import type { PlaceView } from "./index";

/**
 * Normalizes a place name for comparison: NFKD diacritic stripping, lowercase,
 * punctuation removal, and collapsed single spaces.
 */
export function normalizePlaceText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`.,/_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Space-stripped alphanumeric key, e.g. "T. Nagar" -> "tnagar". */
function compactKey(value: string): string {
  return normalizePlaceText(value).replace(/\s+/g, "");
}

/**
 * Transliteration-tolerant canonical key for Indian place names.
 * Handles doubled consonants/vowels ("pudupettai" vs "pudupet"),
 * aspirated consonant spellings (th/t, dh/d, sh/s, zh/l, ph/f), and common suffixes.
 */
export function canonicalPlaceKey(value: string): string {
  let s = compactKey(value);
  if (!s) return "";

  // Collapse repeated letters first so "tt" -> "t", "aa" -> "a", "oo" -> "o", "ee" -> "e".
  s = s.replace(/([a-z])\1+/g, "$1");

  // Common Latin transliteration equivalences for Indian languages.
  s = s
    .replace(/ph/g, "f")
    .replace(/([tdkgb])h/g, "$1")
    .replace(/sh/g, "s")
    .replace(/zh/g, "l")
    .replace(/w/g, "v")
    .replace(/y$/g, "i");

  // Common suffix variations, e.g. "-pettai" / "-petai" <-> "-pet".
  s = s.replace(/petai$/g, "pet").replace(/puram$/g, "pur");

  return s;
}

const MIN_SUBSTRING_LEN = 3;

/**
 * Matches a spoken or typed `placeQuery` against saved Family places.
 * Priority: exact compact match > exact transliteration match > contains match (min 3 chars).
 */
export function matchFamilyPlace(places: readonly PlaceView[], placeQuery: string): PlaceView | null {
  const queryCompact = compactKey(placeQuery);
  const queryCanon = canonicalPlaceKey(placeQuery);
  if (!queryCompact) return null;

  let best: { place: PlaceView; rank: number; lenDiff: number } | null = null;

  for (const place of places) {
    const nameCompact = compactKey(place.name);
    const nameCanon = canonicalPlaceKey(place.name);
    if (!nameCompact) continue;

    let rank = Number.POSITIVE_INFINITY;
    if (nameCompact === queryCompact) {
      rank = 0;
    } else if (nameCanon && nameCanon === queryCanon) {
      rank = 1;
    } else if (
      Math.min(nameCompact.length, queryCompact.length) >= MIN_SUBSTRING_LEN &&
      (nameCompact.includes(queryCompact) || queryCompact.includes(nameCompact))
    ) {
      rank = 2;
    } else if (
      Math.min(nameCanon.length, queryCanon.length) >= MIN_SUBSTRING_LEN &&
      (nameCanon.includes(queryCanon) || queryCanon.includes(nameCanon))
    ) {
      rank = 3;
    }

    if (rank === Number.POSITIVE_INFINITY) continue;

    const lenDiff = Math.abs(nameCompact.length - queryCompact.length);
    if (!best || rank < best.rank || (rank === best.rank && lenDiff < best.lenDiff)) {
      best = { place, rank, lenDiff };
    }
  }

  return best?.place ?? null;
}
