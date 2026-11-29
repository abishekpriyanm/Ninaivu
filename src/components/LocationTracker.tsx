"use client";

import { useEffect, useRef, useState } from "react";
import type { ArrivalAlertItem } from "@/lib/api";
import { isGeolocationSupported, watchArrivals, type GeoWatchStatus } from "@/lib/geo-watch";

type LocationTrackerProps = {
  /** The active member; the watch restarts when the person switches. */
  memberId: string;
  onAlerts: (alerts: ArrivalAlertItem[]) => void;
};

type TrackerState = "off" | "asking" | "on" | "denied" | "unavailable";

/** Remembers only that the person turned tracking on — never a position. */
const ENABLED_KEY = "ninaivu.location.enabled";

function readEnabled(): boolean {
  try {
    return window.localStorage.getItem(ENABLED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeEnabled(on: boolean) {
  try {
    if (on) window.localStorage.setItem(ENABLED_KEY, "1");
    else window.localStorage.removeItem(ENABLED_KEY);
  } catch {
    // Storage blocked: the toggle just won't be remembered.
  }
}

async function permissionState(): Promise<PermissionState | null> {
  try {
    const status = await navigator.permissions.query({ name: "geolocation" });
    return status.state;
  } catch {
    return null;
  }
}

function formatTime(d: Date): string {
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

/**
 * "Remind me when I'm near a place": watches the device position while the
 * site is open and hands any arrival alerts to the parent. Location permission
 * is asked for only when the person taps the button.
 */
export function LocationTracker({ memberId, onAlerts }: LocationTrackerProps) {
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<TrackerState>("off");
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [sendFailed, setSendFailed] = useState(false);

  const onAlertsRef = useRef(onAlerts);
  useEffect(() => {
    onAlertsRef.current = onAlerts;
  }, [onAlerts]);

  // Resume without prompting if the person turned it on before and permission is still granted.
  useEffect(() => {
    if (!isGeolocationSupported() || !readEnabled()) return;
    let cancelled = false;
    void permissionState().then((p) => {
      if (!cancelled && p === "granted") setEnabled(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const stop = watchArrivals({
      onAlerts: (alerts) => onAlertsRef.current(alerts),
      onStatus: (s: GeoWatchStatus) => {
        if (s === "asking") setState("asking");
        else if (s === "watching" || s === "paused") setState("on");
        else if (s === "denied") {
          setState("denied");
          setEnabled(false);
          writeEnabled(false);
        } else if (s === "unavailable") {
          setState("unavailable");
          setEnabled(false);
        }
      },
      onChecked: (at) => {
        setLastChecked(at);
        setSendFailed(false);
      },
      onSendError: () => setSendFailed(true),
    });
    return stop;
  }, [enabled, memberId]);

  const turnOn = () => {
    if (!isGeolocationSupported()) {
      setState("unavailable");
      return;
    }
    setSendFailed(false);
    setState("asking");
    writeEnabled(true);
    setEnabled(true);
  };

  const turnOff = () => {
    writeEnabled(false);
    setEnabled(false);
    setState("off");
    setLastChecked(null);
    setSendFailed(false);
  };

  const isOn = state === "on" && enabled;

  return (
    <section aria-labelledby="location-heading" className="flex flex-col gap-3 rounded-xl border border-hairline bg-surface-card p-5">
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={`h-2 w-2 shrink-0 rounded-full ${isOn ? "bg-primary" : state === "denied" ? "bg-semantic-down" : "bg-muted"}`}
        />
        <h2 id="location-heading" className="text-title-sm text-ink">
          Remind me when I&apos;m near a place
        </h2>
      </div>

      <div aria-live="polite" className="flex flex-col gap-1 text-body-md">
        {state === "off" && (
          <p className="text-body">
            Ninaivu can check your location while this page is open and speak a reminder when you reach a family place.
            Your location is never saved.
          </p>
        )}
        {state === "asking" && <p className="text-body">Waiting for location permission…</p>}
        {isOn && (
          <>
            <p className="text-ink">Watching for family places while Ninaivu is open.</p>
            {lastChecked && (
              <p className="text-body-sm text-body">
                Last checked at <span className="num">{formatTime(lastChecked)}</span>
              </p>
            )}
            {sendFailed && (
              <p className="text-body-sm text-semantic-down">Could not reach Ninaivu just now. Trying again soon.</p>
            )}
          </>
        )}
        {state === "denied" && (
          <>
            <p className="text-semantic-down">Location is off. You can still use Simulate arrival.</p>
            <p className="text-body-sm text-body">
              To turn it on, tap the icon next to the web address, open Permissions, set Location to Allow, then tap Try
              again.
            </p>
          </>
        )}
        {state === "unavailable" && (
          <p className="text-body">
            This browser can&apos;t share your location here. You can still use Simulate arrival.
          </p>
        )}
      </div>

      <button
          type="button"
          onClick={isOn || state === "asking" ? turnOff : turnOn}
          className="min-h-tap self-start rounded-pill bg-surface-strong px-5 text-button text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {isOn || state === "asking"
            ? "Stop watching"
            : state === "denied" || state === "unavailable"
              ? "Try again"
              : "Turn on location reminders"}
        </button>
    </section>
  );
}
