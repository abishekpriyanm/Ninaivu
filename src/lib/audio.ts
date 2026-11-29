"use client";

/**
 * One shared <audio> element for every spoken message (read-backs and reminders).
 * Browsers block autoplay until a user gesture: call unlockAudio() from a tap
 * ("Enable voice reminders", or the mic tap) and later plays work without one.
 */

let player: HTMLAudioElement | null = null;
let unlocked = false;
let cancelPendingPlay: (() => void) | null = null;
const listeners = new Set<(on: boolean) => void>();

/**
 * Builds a valid 0.05 s silent PCM WAV (8000 Hz, 16-bit mono, 400 zero samples = 844 bytes total)
 * so Chrome/Safari actually decode and play frames inside the unlocking user gesture.
 */
function buildSilentWavDataUrl(): string {
  const sampleRate = 8000;
  const samples = 400; // 0.05 s
  const dataBytes = samples * 2; // 16-bit mono
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(binary)}`;
}

let silentWavUrl: string | null = null;
function getSilentWavUrl(): string {
  if (!silentWavUrl) silentWavUrl = buildSilentWavDataUrl();
  return silentWavUrl;
}

function getPlayer(): HTMLAudioElement | null {
  if (typeof Audio === "undefined") return null;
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
  if (!p) return false;
  cancelPendingPlay?.();
  p.pause();
  try {
    p.src = getSilentWavUrl();
    p.currentTime = 0;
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
 * Resolves false (without throwing) if the browser blocked playback or playback was stopped — the text is on screen anyway.
 */
export async function playAudio(audio: SpokenAudio): Promise<boolean> {
  const p = getPlayer();
  if (!p) return false;
  cancelPendingPlay?.();
  p.pause();
  p.src = `data:${audio.mime};base64,${audio.base64}`;
  p.currentTime = 0;
  try {
    await p.play();
  } catch {
    return false;
  }
  return new Promise((resolve) => {
    let settled = false;
    const cleanup = () => {
      p.removeEventListener("ended", onEnded);
      p.removeEventListener("error", onError);
      if (cancelPendingPlay === cancel) cancelPendingPlay = null;
    };
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ok);
    };
    const onEnded = () => finish(true);
    const onError = () => finish(false);
    const cancel = () => finish(false);

    cancelPendingPlay = cancel;
    p.addEventListener("ended", onEnded);
    p.addEventListener("error", onError);
  });
}

export function stopAudio(): void {
  cancelPendingPlay?.();
  player?.pause();
}
