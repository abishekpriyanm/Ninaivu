"use client";

/**
 * One shared <audio> element for every spoken message (read-backs and reminders).
 * Browsers block autoplay until a user gesture: call unlockAudio() from a tap
 * ("Enable voice reminders", or the mic tap) and later plays work without one.
 */

let player: HTMLAudioElement | null = null;
let unlocked = false;
const listeners = new Set<(on: boolean) => void>();

// A 0.05 s silent WAV, played once inside the unlocking gesture.
const SILENT_WAV =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";

function getPlayer(): HTMLAudioElement {
  if (!player) {
    player = new Audio();
    player.preload = "auto";
  }
  return player;
}

export function isAudioUnlocked(): boolean {
  return unlocked;
}

export function onAudioUnlockChange(fn: (on: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Call from a click/tap handler. Resolves true when audio can now play without a gesture. */
export async function unlockAudio(): Promise<boolean> {
  const p = getPlayer();
  try {
    p.src = SILENT_WAV;
    await p.play();
    unlocked = true;
  } catch {
    unlocked = false;
  }
  listeners.forEach((fn) => fn(unlocked));
  return unlocked;
}

export type SpokenAudio = { base64: string; mime: string };

/**
 * Plays base64 audio from the server and resolves when it finishes.
 * Resolves false (without throwing) if the browser blocked playback — the text is on screen anyway.
 */
export async function playAudio(audio: SpokenAudio): Promise<boolean> {
  const p = getPlayer();
  p.pause();
  p.src = `data:${audio.mime};base64,${audio.base64}`;
  try {
    await p.play();
  } catch {
    return false;
  }
  return new Promise((resolve) => {
    const end = () => {
      p.removeEventListener("ended", end);
      p.removeEventListener("error", end);
      resolve(true);
    };
    p.addEventListener("ended", end);
    p.addEventListener("error", end);
  });
}

export function stopAudio(): void {
  player?.pause();
}
