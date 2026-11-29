"use client";

import "leaflet/dist/leaflet.css";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Circle, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { PlaceSearchResult, PlaceView } from "@/server/places";

export type SelectedPoint = {
  lat: number;
  lng: number;
  label: string;
  osmId?: string;
  placeId?: string;
};

type PlacesMapProps = {
  homeLat: number;
  homeLng: number;
  savedPlaces: PlaceView[];
  candidates: PlaceSearchResult[];
  selected: SelectedPoint | null;
  radiusM: number;
  onSelectCandidate: (candidate: PlaceSearchResult) => void;
  onSelectSaved: (place: PlaceView) => void;
  onSelectCustomPoint: (lat: number, lng: number) => void;
};

function createPinIcon(kind: "selected" | "candidate" | "saved", index?: number): L.DivIcon {
  if (kind === "selected") {
    return L.divIcon({
      className: "",
      iconSize: [28, 36],
      iconAnchor: [14, 34],
      html: `<svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M14 1C6.82 1 1 6.82 1 14c0 9.75 13 21 13 21s13-11.25 13-21C27 6.82 21.18 1 14 1Z" fill="#0052ff" stroke="#ffffff" stroke-width="2"/>
        <circle cx="14" cy="14" r="5" fill="#ffffff"/>
      </svg>`,
    });
  }

  if (kind === "candidate") {
    const label = index !== undefined ? String(index + 1) : "";
    return L.divIcon({
      className: "",
      iconSize: [26, 26],
      iconAnchor: [13, 13],
      html: `<div style="width:26px;height:26px;border-radius:9999px;background:#ffffff;border:2.5px solid #0052ff;color:#0052ff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(10,11,13,0.18);">${label}</div>`,
    });
  }

  return L.divIcon({
    className: "",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<div style="width:22px;height:22px;border-radius:9999px;background:#0a0b0d;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(10,11,13,0.2);"></div>`,
  });
}

function MapInteractions({
  selected,
  radiusM,
  onSelectCustomPoint,
}: {
  selected: SelectedPoint | null;
  radiusM: number;
  onSelectCustomPoint: (lat: number, lng: number) => void;
}) {
  const map = useMap();
  const radiusRef = useRef(radiusM);
  useEffect(() => {
    radiusRef.current = radiusM;
  }, [radiusM]);

  useMapEvents({
    click(event) {
      onSelectCustomPoint(event.latlng.lat, event.latlng.lng);
    },
  });

  // Re-center when the selected coordinate changes; do not snap on every slider step.
  const lat = selected?.lat ?? null;
  const lng = selected?.lng ?? null;

  useEffect(() => {
    if (lat === null || lng === null) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bounds = L.latLng(lat, lng).toBounds(Math.max(radiusRef.current * 2.6, 1200));
    map.fitBounds(bounds, { padding: [24, 24], maxZoom: 16, animate: !reducedMotion });
  }, [map, lat, lng]);

  return null;
}

export default function PlacesMap({
  homeLat,
  homeLng,
  savedPlaces,
  candidates,
  selected,
  radiusM,
  onSelectCandidate,
  onSelectSaved,
  onSelectCustomPoint,
}: PlacesMapProps) {
  const selectedIcon = useMemo(() => createPinIcon("selected"), []);
  const savedIcon = useMemo(() => createPinIcon("saved"), []);
  const candidateIcons = useMemo(
    () => candidates.map((_, idx) => createPinIcon("candidate", idx)),
    [candidates],
  );

  const initialCenter: [number, number] = selected
    ? [selected.lat, selected.lng]
    : [homeLat, homeLng];

  // MapContainer calls map.remove() on effect cleanup but keeps its context, so when
  // Next's cacheComponents hides this route in <Activity> and shows it again, layers
  // re-attach to a destroyed map ("reading 'appendChild'"). Mount the map only while
  // effects are live, so every reveal builds a fresh Leaflet map.
  const [effectsLive, setEffectsLive] = useState(false);
  useEffect(() => {
    // The re-render is the point: it mounts the map only once effects are live.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEffectsLive(true);
    return () => setEffectsLive(false);
  }, []);

  return (
    <div className="relative isolate z-0 h-72 w-full overflow-hidden rounded-xl border border-hairline bg-surface-soft sm:h-80">
      {effectsLive && (
      <MapContainer
        center={initialCenter}
        zoom={13}
        scrollWheelZoom={false}
        className="h-full w-full"
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="© OpenStreetMap contributors"
        />

        <MapInteractions
          selected={selected}
          radiusM={radiusM}
          onSelectCustomPoint={onSelectCustomPoint}
        />

        {savedPlaces.map((place) => {
          const isSelectedSaved =
            selected?.placeId === place.id ||
            (selected &&
              Math.abs(selected.lat - place.lat) < 1e-6 &&
              Math.abs(selected.lng - place.lng) < 1e-6);
          if (isSelectedSaved) return null;

          return (
            <Marker
              key={`saved-${place.id}`}
              position={[place.lat, place.lng]}
              icon={savedIcon}
              title={place.name}
              alt={place.name}
              eventHandlers={{
                click: () => onSelectSaved(place),
              }}
            >
              <Tooltip direction="top" offset={[0, -10]}>
                {place.name}
              </Tooltip>
            </Marker>
          );
        })}

        {candidates.map((candidate, index) => {
          const isSelectedCandidate =
            selected?.osmId === candidate.osmId ||
            (selected &&
              Math.abs(selected.lat - candidate.lat) < 1e-6 &&
              Math.abs(selected.lng - candidate.lng) < 1e-6);
          if (isSelectedCandidate) return null;

          return (
            <Marker
              key={candidate.osmId}
              position={[candidate.lat, candidate.lng]}
              icon={candidateIcons[index]}
              title={candidate.name}
              alt={candidate.name}
              eventHandlers={{
                click: () => onSelectCandidate(candidate),
              }}
            >
              <Tooltip direction="top" offset={[0, -10]}>
                {candidate.name}
              </Tooltip>
            </Marker>
          );
        })}

        {selected && (
          <>
            <Circle
              center={[selected.lat, selected.lng]}
              radius={radiusM}
              pathOptions={{
                color: "#0052ff",
                weight: 2,
                opacity: 1,
                fillColor: "#0052ff",
                fillOpacity: 0.1,
              }}
            />
            <Marker
              position={[selected.lat, selected.lng]}
              icon={selectedIcon}
              title={selected.label}
              alt={selected.label}
            >
              <Tooltip direction="top" offset={[0, -28]}>
                {selected.label}
              </Tooltip>
            </Marker>
          </>
        )}
      </MapContainer>
      )}
    </div>
  );
}
