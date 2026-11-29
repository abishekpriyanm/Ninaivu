"use client";

import { useEffect, useRef } from "react";

export const POLL_INTERVAL_MS = 3000;

/**
 * Polls `onPoll` every `intervalMs` while the document is visible.
 * Pauses automatically when the tab is hidden and runs an immediate refresh on return.
 */
export function useVisibilityPoll(
  onPoll: (signal: AbortSignal) => Promise<void> | void,
  intervalMs = POLL_INTERVAL_MS,
  enabled = true,
): void {
  const onPollRef = useRef(onPoll);

  useEffect(() => {
    onPollRef.current = onPoll;
  }, [onPoll]);

  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;

    let timer: ReturnType<typeof setInterval> | null = null;
    let inFlight: AbortController | null = null;
    let disposed = false;

    const run = async () => {
      if (disposed || document.visibilityState !== "visible" || inFlight) return;
      const controller = new AbortController();
      inFlight = controller;
      try {
        await onPollRef.current(controller.signal);
      } catch {
        // Polling errors are handled by caller or ignored on abort; next tick retries.
      } finally {
        if (inFlight === controller) {
          inFlight = null;
        }
      }
    };

    const startTimer = () => {
      if (timer || document.visibilityState !== "visible") return;
      timer = setInterval(() => {
        void run();
      }, intervalMs);
    };

    const stopTimer = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (inFlight) {
        inFlight.abort();
        inFlight = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void run();
        startTimer();
      } else {
        stopTimer();
      }
    };

    startTimer();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      stopTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [intervalMs, enabled]);
}
