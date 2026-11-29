"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { isAudioUnlocked, onAudioUnlockChange, unlockAudio } from "@/lib/audio";

/** Remembers only that the person turned voice reminders on in this tab session. */
const VOICE_KEY = "ninaivu.voice.enabled";

function readRemembered(): boolean {
  try {
    return window.sessionStorage.getItem(VOICE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeRemembered(on: boolean) {
  try {
    if (on) window.sessionStorage.setItem(VOICE_KEY, "1");
    else window.sessionStorage.removeItem(VOICE_KEY);
  } catch {
    // Storage blocked: the person will just see the button again after a reload.
  }
}

const noopSubscribe = () => () => {};

/** True once the browser lets spoken reminders play without a tap. */
export function useAudioUnlocked(): boolean {
  return useSyncExternalStore(onAudioUnlockChange, isAudioUnlocked, () => false);
}

type EnableVoiceButtonProps = {
  sarvamEnabled: boolean;
};

/**
 * "Enable voice reminders": one tap per session satisfies the browser autoplay rule so arrival
 * reminders can speak by themselves. Hidden when Sarvam is off or audio is already unlocked.
 * After a reload in the same session, the next tap anywhere on the page re-unlocks silently.
 */
export function EnableVoiceButton({ sarvamEnabled }: EnableVoiceButtonProps) {
  const unlocked = useAudioUnlocked();
  const remembered = useSyncExternalStore(noopSubscribe, readRemembered, () => false);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!sarvamEnabled || !remembered || unlocked) return;
    const onGesture = () => {
      document.removeEventListener("click", onGesture, true);
      document.removeEventListener("keydown", onGesture, true);
      void unlockAudio().then((ok) => {
        if (!ok) setFailed(true);
      });
    };
    document.addEventListener("click", onGesture, true);
    document.addEventListener("keydown", onGesture, true);
    return () => {
      document.removeEventListener("click", onGesture, true);
      document.removeEventListener("keydown", onGesture, true);
    };
  }, [sarvamEnabled, remembered, unlocked]);

  if (!sarvamEnabled || unlocked || (remembered && !failed)) return null;

  const handleClick = async () => {
    setPending(true);
    const ok = await unlockAudio();
    setPending(false);
    setFailed(!ok);
    writeRemembered(ok);
  };

  return (
    <div className="flex w-full flex-col gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => void handleClick()}
        className="h-cta w-full rounded-pill bg-primary px-8 text-button text-on-primary hover:bg-primary-active active:bg-primary-active disabled:bg-primary-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        Enable voice reminders
      </button>
      <p aria-live="polite" className="text-body-sm text-body">
        {failed
          ? "Sound is still blocked. Tap again, or check that this tab isn't muted."
          : "Tap once so Ninaivu can speak reminders when you reach a place."}
      </p>
    </div>
  );
}
