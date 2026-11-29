"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { PlaceSearchResult, PlaceView } from "@/server/places";
import type { SelectedPoint } from "./PlacesMap";
import sliderStyles from "./PlacesSlider.module.css";

const RADIUS_MIN_M = 250;
const RADIUS_MAX_M = 2000;
const RADIUS_STEP_M = 50;
const RADIUS_DEFAULT_M = 1000;
const SEARCH_DEBOUNCE_MS = 650;

const PlacesMap = dynamic(() => import("./PlacesMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-72 w-full items-center justify-center rounded-xl border border-hairline bg-surface-soft text-body-md text-body sm:h-80">
      Loading map…
    </div>
  ),
});

export function formatRadius(meters: number): string {
  return meters >= 1000
    ? `${(meters / 1000).toLocaleString("en-IN", { maximumFractionDigits: 2 })} km`
    : `${meters} m`;
}

type PlacesClientProps = {
  homeTown: string;
  homeLat: number;
  homeLng: number;
  initialPlaces: PlaceView[];
  demoMemberId: string | null;
};

export function PlacesClient({
  homeTown,
  homeLat,
  homeLng,
  initialPlaces,
  demoMemberId,
}: PlacesClientProps) {
  const searchInputId = useId();
  const radiusInputId = useId();
  const nameInputId = useId();
  const nameHintId = useId();

  const [savedPlaces, setSavedPlaces] = useState<PlaceView[]>(initialPlaces);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<PlaceSearchResult[]>([]);

  const [selected, setSelected] = useState<SelectedPoint | null>(() => {
    const first = initialPlaces[0];
    if (!first) return null;
    return {
      lat: first.lat,
      lng: first.lng,
      label: first.name,
      placeId: first.id,
    };
  });
  const [placeName, setPlaceName] = useState(() => initialPlaces[0]?.name ?? "");
  const [radiusM, setRadiusM] = useState(() => initialPlaces[0]?.radiusM ?? RADIUS_DEFAULT_M);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  const searchAbortRef = useRef<AbortController | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const demoAttemptedRef = useRef(false);

  const fetchWithSession = useCallback(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const res = await fetch(input, init);
      if (res.status === 401 && demoMemberId && !demoAttemptedRef.current) {
        demoAttemptedRef.current = true;
        const demoRes = await fetch("/api/auth/demo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memberId: demoMemberId }),
        });
        if (demoRes.ok) {
          return fetch(input, init);
        }
      }
      return res;
    },
    [demoMemberId],
  );

  const selectCandidate = useCallback((candidate: PlaceSearchResult) => {
    setSelected({
      lat: candidate.lat,
      lng: candidate.lng,
      label: candidate.name,
      osmId: candidate.osmId,
    });
    setPlaceName(candidate.name);
    setSaveError(null);
    setStatusMessage(`Selected ${candidate.name}.`);
  }, []);

  const selectSavedPlace = useCallback((place: PlaceView) => {
    setSelected({
      lat: place.lat,
      lng: place.lng,
      label: place.name,
      placeId: place.id,
    });
    setPlaceName(place.name);
    setRadiusM(place.radiusM);
    setSaveError(null);
    setStatusMessage(`Selected saved place ${place.name}, radius ${formatRadius(place.radiusM)}.`);
  }, []);

  const selectCustomPoint = useCallback(
    (lat: number, lng: number) => {
      const label = placeName.trim() || "Pinned spot";
      setSelected({ lat, lng, label });
      setSaveError(null);
      setStatusMessage("Moved pin on map.");
    },
    [placeName],
  );

  const runSearch = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      searchAbortRef.current?.abort();

      if (!trimmed) {
        setCandidates([]);
        setSearchError(null);
        setSearching(false);
        return;
      }

      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearching(true);
      setSearchError(null);
      setAuthNeeded(false);

      try {
        const res = await fetchWithSession(`/api/places/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });

        if (res.status === 401) {
          setAuthNeeded(true);
          setSearchError("Log in to search OpenStreetMap places.");
          return;
        }

        const data = (await res.json()) as { results?: PlaceSearchResult[]; message?: string };
        if (!res.ok) {
          setSearchError(data.message ?? "Could not search places right now.");
          return;
        }

        const results = data.results ?? [];
        setCandidates(results);
        if (results.length === 0) {
          setStatusMessage(`No matches found for "${trimmed}".`);
        } else {
          selectCandidate(results[0]);
          setStatusMessage(
            `Found ${results.length} ${results.length === 1 ? "place" : "places"}. Selected ${results[0].name}.`,
          );
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setSearchError("Could not search places right now.");
      } finally {
        if (searchAbortRef.current === controller) {
          setSearching(false);
        }
      }
    },
    [fetchWithSession, selectCandidate],
  );

  function handleQueryChange(nextQuery: string) {
    setQuery(nextQuery);
    const trimmed = nextQuery.trim();
    if (trimmed.length < 2) {
      searchAbortRef.current?.abort();
      setSearching(false);
    }
    if (!trimmed) {
      setCandidates([]);
      setSearchError(null);
    }
  }

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    const timer = setTimeout(() => {
      void runSearch(trimmed);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, runSearch]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchError("Enter a place name to search.");
      searchInputRef.current?.focus();
      return;
    }
    void runSearch(trimmed);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) {
      event.preventDefault();
    }
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setAuthNeeded(false);

    if (!selected) {
      setSaveError("Search for a place or tap the map first.");
      searchInputRef.current?.focus();
      return;
    }

    const trimmedName = placeName.trim();
    if (!trimmedName) {
      setSaveError("Enter a name for this place.");
      nameInputRef.current?.focus();
      return;
    }

    setSaving(true);
    try {
      const res = await fetchWithSession("/api/places", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          lat: selected.lat,
          lng: selected.lng,
          radiusM,
        }),
      });

      if (res.status === 401) {
        setAuthNeeded(true);
        setSaveError("Log in to save Family places.");
        return;
      }

      const data = (await res.json()) as { place?: PlaceView; message?: string };
      if (!res.ok || !data.place) {
        setSaveError(data.message ?? "Could not save this place.");
        return;
      }

      const saved = data.place;
      setSavedPlaces((prev) => {
        const idx = prev.findIndex((p) => p.id === saved.id);
        const next = idx >= 0 ? prev.map((p, i) => (i === idx ? saved : p)) : [...prev, saved];
        return next.sort((a, b) => a.name.localeCompare(b.name));
      });
      setSelected({
        lat: saved.lat,
        lng: saved.lng,
        label: saved.name,
        placeId: saved.id,
        osmId: selected.osmId,
      });
      setPlaceName(saved.name);
      setRadiusM(saved.radiusM);
      setStatusMessage(`Saved ${saved.name} (${formatRadius(saved.radiusM)}).`);

      // Refresh from GET /api/places so UI stays in sync with the server list.
      const listRes = await fetchWithSession("/api/places");
      if (listRes.ok) {
        const listData = (await listRes.json()) as { places?: PlaceView[] };
        if (listData.places) {
          setSavedPlaces(listData.places);
        }
      }
    } catch {
      setSaveError("Could not save this place. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const sliderProgressPct =
    ((radiusM - RADIUS_MIN_M) / (RADIUS_MAX_M - RADIUS_MIN_M)) * 100;

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="places-page-heading" className="flex flex-col gap-1">
        <h1 id="places-page-heading" className="text-title-lg text-ink">
          Places
        </h1>
        <p className="text-body-md text-body">
          Near {homeTown}. Search a spot, set the alert radius, and save it for your family.
        </p>
      </section>

      <search>
        <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2">
          <label htmlFor={searchInputId} className="text-title-sm text-ink">
            Search OpenStreetMap
          </label>
          <div className="flex items-center gap-2">
            <input
              ref={searchInputRef}
              id={searchInputId}
              name="q"
              type="search"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              enterKeyHint="search"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="e.g. Pudupet, Mylapore"
              className="min-h-tap w-full flex-1 rounded-pill border border-hairline bg-surface-strong px-5 py-3 text-body-md text-ink placeholder:text-body focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            />
            <button
              type="submit"
              className="inline-flex min-h-tap shrink-0 items-center justify-center rounded-pill bg-surface-strong px-5 py-3 text-button text-ink transition-colors hover:bg-hairline focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              {searching ? "Searching…" : "Search"}
            </button>
          </div>
          {searchError && (
            <p role="alert" className="text-body-sm text-semantic-down">
              {searchError}{" "}
              {authNeeded && (
                <Link href="/login" className="font-semibold text-primary underline">
                  Log in
                </Link>
              )}
            </p>
          )}
        </form>
      </search>

      {candidates.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-title-sm text-ink">Search results</p>
          <ul className="flex flex-col gap-2">
            {candidates.map((candidate, index) => {
              const isSelected = selected?.osmId === candidate.osmId;
              return (
                <li key={candidate.osmId}>
                  <button
                    type="button"
                    onClick={() => selectCandidate(candidate)}
                    aria-pressed={isSelected}
                    className={`flex min-h-tap w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                      isSelected
                        ? "border-primary bg-surface-soft"
                        : "border-hairline bg-surface-card hover:bg-surface-soft"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`num mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-body-sm ${
                        isSelected
                          ? "bg-primary text-on-primary"
                          : "bg-surface-strong text-ink"
                      }`}
                    >
                      {index + 1}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-title-md text-ink">{candidate.name}</span>
                      <span className="text-body-sm text-body">{candidate.displayName}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <PlacesMap
        homeLat={homeLat}
        homeLng={homeLng}
        savedPlaces={savedPlaces}
        candidates={candidates}
        selected={selected}
        radiusM={radiusM}
        onSelectCandidate={selectCandidate}
        onSelectSaved={selectSavedPlace}
        onSelectCustomPoint={selectCustomPoint}
      />

      <form
        onSubmit={handleSave}
        noValidate
        className="flex flex-col gap-5 rounded-xl border border-hairline bg-surface-card p-5"
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={radiusInputId} className="text-title-sm text-ink">
              Alert radius
            </label>
            <span className="num text-number-display text-ink">{formatRadius(radiusM)}</span>
          </div>

          <input
            id={radiusInputId}
            name="radiusM"
            type="range"
            min={RADIUS_MIN_M}
            max={RADIUS_MAX_M}
            step={RADIUS_STEP_M}
            value={radiusM}
            aria-valuetext={formatRadius(radiusM)}
            onChange={(e) => setRadiusM(Number(e.target.value))}
            style={{ "--slider-progress": `${sliderProgressPct}%` } as React.CSSProperties}
            className={sliderStyles.slider}
          />

          <div className="flex justify-between text-body-sm text-body">
            <span className="num">{formatRadius(RADIUS_MIN_M)}</span>
            <span className="num">{formatRadius(RADIUS_MAX_M)}</span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={nameInputId} className="text-title-sm text-ink">
            Place name
          </label>
          <p id={nameHintId} className="text-body-sm text-body">
            Voice reminders match this name first.
          </p>
          <input
            ref={nameInputRef}
            id={nameInputId}
            name="name"
            type="text"
            required
            maxLength={100}
            value={placeName}
            aria-describedby={nameHintId}
            aria-invalid={saveError && !placeName.trim() ? "true" : undefined}
            onChange={(e) => {
              setPlaceName(e.target.value);
              if (saveError) setSaveError(null);
            }}
            placeholder="e.g. Pudupet"
            className="min-h-tap w-full rounded-md border border-hairline bg-canvas px-4 py-3 text-body-md text-ink placeholder:text-body focus:border-2 focus:border-primary focus:outline-none"
          />
        </div>

        {!selected && (
          <p className="text-body-sm text-body">
            Search for a place above or tap anywhere on the map to place the pin.
          </p>
        )}

        {saveError && (
          <p role="alert" className="text-body-sm text-semantic-down">
            {saveError}{" "}
            {authNeeded && (
              <Link href="/login" className="font-semibold text-primary underline">
                Log in
              </Link>
            )}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-cta w-full items-center justify-center rounded-pill bg-primary px-8 text-button text-on-primary transition-colors hover:bg-primary-active disabled:cursor-not-allowed disabled:bg-primary-disabled focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          {saving ? "Saving…" : "Save place"}
        </button>
      </form>

      <div
        aria-live="polite"
        className={statusMessage ? "rounded-lg bg-surface-strong px-4 py-3 text-body-md text-ink" : "sr-only"}
      >
        {statusMessage}
      </div>

      <section
        aria-labelledby="saved-places-heading"
        className="rounded-xl border border-hairline bg-surface-card p-5"
      >
        <h2 id="saved-places-heading" className="text-title-sm text-ink">
          Family places
        </h2>
        {savedPlaces.length === 0 ? (
          <p className="mt-2 text-body-md text-body">No places saved yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline">
            {savedPlaces.map((place) => {
              const isSelected = selected?.placeId === place.id;
              return (
                <li key={place.id}>
                  <button
                    type="button"
                    onClick={() => selectSavedPlace(place)}
                    aria-pressed={isSelected}
                    className="flex min-h-tap w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                  >
                    <span className="text-title-md text-ink">{place.name}</span>
                    <span className="num text-body-md text-body">
                      {formatRadius(place.radiusM)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
