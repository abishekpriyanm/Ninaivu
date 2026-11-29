"use client";

/**
 * Browser recording for voice errands and replies.
 * MediaRecorder WebM/Opus (accepted by Sarvam speech-to-text as-is), auto-stops at maxMs.
 * The microphone is released as soon as recording stops; audio lives only in memory until sent.
 */

export const MAX_RECORDING_MS = 25_000;

export type RecorderErrorCode = "UNSUPPORTED" | "PERMISSION_DENIED" | "NO_MIC" | "FAILED";

export class RecorderError extends Error {
  constructor(
    readonly code: RecorderErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RecorderError";
  }
}

export type Recording = { blob: Blob; mime: string; durationMs: number };

export type RecorderHandle = {
  /** Stops recording and resolves with the audio. Safe to call more than once. */
  stop: () => Promise<Recording>;
  /** Stops and throws the audio away (e.g. the user cancelled). */
  cancel: () => void;
  /** Resolves when recording ends for any reason (stop, cancel or maxMs). */
  done: Promise<Recording | null>;
};

const PREFERRED_MIME = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];

export function isRecordingSupported(): boolean {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

function pickMime(): string | undefined {
  return PREFERRED_MIME.find((m) => MediaRecorder.isTypeSupported(m));
}

/** Asks for the mic (if needed) and starts recording. Throws RecorderError. */
export async function startRecording(opts: { maxMs?: number } = {}): Promise<RecorderHandle> {
  if (!isRecordingSupported()) throw new RecorderError("UNSUPPORTED", "This browser can't record audio.");
  const maxMs = opts.maxMs ?? MAX_RECORDING_MS;

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      throw new RecorderError("PERMISSION_DENIED", "Microphone permission was denied.");
    }
    if (name === "NotFoundError") throw new RecorderError("NO_MIC", "No microphone was found.");
    throw new RecorderError("FAILED", "Couldn't start the microphone.");
  }

  const mime = pickMime();
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  const startedAt = Date.now();
  let cancelled = false;

  const done = new Promise<Recording | null>((resolve) => {
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      clearTimeout(timer);
      if (cancelled) return resolve(null);
      const type = recorder.mimeType || mime || "audio/webm";
      resolve({ blob: new Blob(chunks, { type }), mime: type.split(";")[0], durationMs: Date.now() - startedAt });
    };
  });

  const timer = setTimeout(() => {
    if (recorder.state !== "inactive") recorder.stop();
  }, maxMs);
  recorder.start();

  return {
    done,
    stop: async () => {
      if (recorder.state !== "inactive") recorder.stop();
      const rec = await done;
      if (!rec) throw new RecorderError("FAILED", "Recording was cancelled.");
      return rec;
    },
    cancel: () => {
      cancelled = true;
      if (recorder.state !== "inactive") recorder.stop();
    },
  };
}

/** Builds the multipart body the voice routes expect: field "audio". */
export function audioFormData(rec: Recording, extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const ext = rec.mime.includes("ogg") ? "ogg" : rec.mime.includes("mp4") ? "m4a" : "webm";
  fd.append("audio", rec.blob, `speech.${ext}`);
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  return fd;
}
