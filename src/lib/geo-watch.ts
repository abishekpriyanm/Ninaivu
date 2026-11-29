/**
 * geo-watch — watches the device position while Ninaivu is open and asks the
 * server whether the member has reached a family place (POST /api/position).
 *
 * Privacy (AGENT.md "No location history"): positions are never written to
 * storage or logs. The only position kept is the last one sent, in memory,
 * for the 100 m throttle check; it is dropped when the watch stops.
 */
import type { ArrivalAlertItem } from "@/lib/api";
import { distanceMeters, type LatLng } from "@/server/geo";

/** Send at most one position every 30 s… */
export const SEND_INTERVAL_MS = 30_000;
/** …unless the device moved at least 100 m since the last send. */
export const SEND_DISTANCE_M = 100;

export type LastSent = { at: number; pos: LatLng };

/** Pure throttle rule: should this position be sent now? */
export function shouldSend(last: LastSent | null, now: number, pos: LatLng): boolean {
  if (!last) return true;
  if (now - last.at >= SEND_INTERVAL_MS) return true;
  return distanceMeters(last.pos, pos) >= SEND_DISTANCE_M;
}

export type GeoWatchStatus = "asking" | "watching" | "paused" | "denied" | "unavailable";

export type GeoWatchOptions = {
  onAlerts: (alerts: ArrivalAlertItem[]) => void;
  onStatus?: (status: GeoWatchStatus) => void;
  /** Called after each successful server check (time only, never the position). */
  onChecked?: (at: Date) => void;
  /** Called when a send fails (network / server error). The watch keeps running. */
  onSendError?: (err: unknown) => void;
  /** Injection points for tests. */
  geolocation?: Geolocation | null;
  send?: (pos: LatLng) => Promise<ArrivalAlertItem[]>;
  now?: () => number;
};

/** True when this browser can share its location with the page. */
export function isGeolocationSupported(): boolean {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) return false;
  return typeof window === "undefined" || window.isSecureContext !== false;
}

/** Default sender: POST /api/position → { alerts }. */
export async function postPosition(pos: LatLng): Promise<ArrivalAlertItem[]> {
  const res = await fetch("/api/position", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lat: pos.lat, lng: pos.lng }),
  });
  if (!res.ok) throw new Error(`Position check failed (${res.status})`);
  const data = (await res.json()) as { alerts?: ArrivalAlertItem[] };
  return Array.isArray(data.alerts) ? data.alerts : [];
}

const WATCH_OPTIONS: PositionOptions = {
  enableHighAccuracy: false,
  maximumAge: 15_000,
  timeout: 60_000,
};

/**
 * Starts watching. The first call to watchPosition triggers the browser's
 * permission prompt, so call this only from a user tap (or when permission
 * is already granted). Pauses while the tab is hidden. Returns a stop function.
 */
export function watchArrivals(opts: GeoWatchOptions): () => void {
  const geo =
    opts.geolocation !== undefined ? opts.geolocation : isGeolocationSupported() ? navigator.geolocation : null;
  const send = opts.send ?? postPosition;
  const now = opts.now ?? Date.now;
  const doc = typeof document !== "undefined" ? document : null;

  if (!geo) {
    opts.onStatus?.("unavailable");
    return () => {};
  }

  let stopped = false;
  let watchId: number | null = null;
  let last: LastSent | null = null;
  let inFlight = false;
  let hasFix = false;

  const onPosition = (p: GeolocationPosition) => {
    if (stopped) return;
    if (!hasFix) {
      hasFix = true;
      opts.onStatus?.("watching");
    }
    const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
    const t = now();
    if (inFlight || !shouldSend(last, t, pos)) return;
    last = { at: t, pos };
    inFlight = true;
    send(pos)
      .then((alerts) => {
        if (stopped) return;
        opts.onChecked?.(new Date(t));
        if (alerts.length > 0) opts.onAlerts(alerts);
      })
      .catch((err: unknown) => {
        if (!stopped) opts.onSendError?.(err);
      })
      .finally(() => {
        inFlight = false;
      });
  };

  const onError = (err: GeolocationPositionError) => {
    if (stopped) return;
    if (err.code === err.PERMISSION_DENIED) {
      stop();
      opts.onStatus?.("denied");
    } else if (err.code === err.POSITION_UNAVAILABLE && !hasFix) {
      opts.onStatus?.("unavailable");
    }
    // TIMEOUT: keep watching; the next fix will arrive on its own.
  };

  const start = () => {
    if (watchId !== null || stopped) return;
    if (!hasFix) opts.onStatus?.("asking");
    else opts.onStatus?.("watching");
    watchId = geo.watchPosition(onPosition, onError, WATCH_OPTIONS);
  };

  const pause = () => {
    if (watchId === null) return;
    geo.clearWatch(watchId);
    watchId = null;
  };

  const onVisibility = () => {
    if (!doc || stopped) return;
    if (doc.visibilityState === "hidden") {
      pause();
      opts.onStatus?.("paused");
    } else {
      start();
    }
  };

  function stop() {
    if (stopped) return;
    stopped = true;
    pause();
    last = null;
    doc?.removeEventListener("visibilitychange", onVisibility);
  }

  doc?.addEventListener("visibilitychange", onVisibility);
  if (!doc || doc.visibilityState !== "hidden") start();
  else opts.onStatus?.("paused");

  return stop;
}
