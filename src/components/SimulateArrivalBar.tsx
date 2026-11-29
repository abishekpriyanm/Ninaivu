"use client";

import type { PlaceItem } from "@/lib/api";

type SimulateArrivalBarProps = {
  places: PlaceItem[];
  selectedPlaceId: string;
  pending?: boolean;
  onSelectPlace: (placeId: string) => void;
  onSimulate: () => void;
};

/** Place picker + "Simulate arrival" secondary button. */
export function SimulateArrivalBar({
  places,
  selectedPlaceId,
  pending = false,
  onSelectPlace,
  onSimulate,
}: SimulateArrivalBarProps) {
  if (places.length === 0) return null;

  return (
    <div className="flex w-full flex-col gap-3 rounded-xl border border-hairline bg-surface-card p-5">
      <div className="flex flex-col gap-1">
        <label htmlFor="simulate-place" className="text-title-sm text-ink">
          Test arrival at a family place
        </label>
        <p className="text-body-sm text-body">For demos: pretend you just reached the place.</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <select
          id="simulate-place"
          name="simulatePlaceId"
          value={selectedPlaceId}
          disabled={pending}
          onChange={(e) => onSelectPlace(e.target.value)}
          className="min-h-tap flex-1 rounded-md border border-hairline bg-canvas px-4 text-body-md text-ink focus-visible:outline-2 focus-visible:outline-primary"
        >
          {places.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={pending || !selectedPlaceId}
          onClick={onSimulate}
          className="min-h-tap shrink-0 rounded-pill bg-surface-strong px-5 text-button text-ink disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {pending ? "Checking…" : "Simulate arrival"}
        </button>
      </div>
    </div>
  );
}
