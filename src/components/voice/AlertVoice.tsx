"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReminderItem } from "@/lib/api";
import { playAudio, stopAudio, type SpokenAudio } from "@/lib/audio";
import { audioFormData, isRecordingSupported, RecorderError, startRecording, type RecorderHandle, type Recording } from "@/lib/recorder";

/** GET /api/voice/reminder/:id */
type ReminderSpeechResponse = { text: string; audio: SpokenAudio };

/** POST /api/voice/reply/:id */
type ReplyResponse = {
  transcript: string;
  intent: "ACCEPT" | "DONE" | "LATER" | "DECLINE" | "UNCLEAR";
  reminder: ReminderItem;
  readBack?: { text: string; audio: SpokenAudio };
};

type ErrorBody = { code?: unknown; message?: unknown; acceptedBy?: unknown };

/**
 * off     — voice is not available for this alert (Sarvam off / 502 / 503): plain text-and-buttons sheet
 * loading — fetching the spoken reminder
 * ready   — spoken text shown, mic available
 */
type Phase = "off" | "loading" | "ready" | "recording" | "sending";

export type AlertVoice = {
  /** Voice UI should show (mic, spoken text). False = fall back silently to the typed sheet. */
  active: boolean;
  phase: Phase;
  /** The reminder as spoken, in the recipient's language. */
  spokenText: string | null;
  /** What the recipient said. */
  transcript: string | null;
  /** "You're getting it" / "Appa is getting it" / "Marked done" / the UNCLEAR prompt. */
  outcome: string | null;
  toggleRecording: () => void;
};

function isSarvamDown(status: number, body: ErrorBody): boolean {
  return status === 503 || status === 502 || body.code === "SARVAM_KEY_NOT_SET" || body.code === "SARVAM_UNAVAILABLE";
}

function outcomeText(result: ReplyResponse): string {
  switch (result.intent) {
    case "ACCEPT":
      return "You're getting it";
    case "DONE":
      return "Marked done";
    case "LATER":
      return "Okay, I'll remind you later";
    case "DECLINE":
      return result.reminder.status === "OPEN" ? "Okay, it's back on the family list" : "Okay, declined";
    case "UNCLEAR":
      return result.readBack?.text ?? "Sorry, say yes I'll get it, or bought it.";
  }
}

/**
 * Spoken arrival reminder + voice reply for one alert. Mount it in a component keyed by the
 * reminder id so its state starts fresh for every alert.
 */
export function useAlertVoice(opts: {
  reminderId: string;
  enabled: boolean;
  onReminder: (reminder: ReminderItem) => void;
  onConflict: (reminderId: string, winnerName: string) => void;
}): AlertVoice {
  const { reminderId, enabled } = opts;
  const [phase, setPhase] = useState<Phase>("loading");
  const [spokenText, setSpokenText] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);

  const recorderRef = useRef<RecorderHandle | null>(null);
  const mountedRef = useRef(true);
  const callbacksRef = useRef(opts);
  useEffect(() => {
    callbacksRef.current = opts;
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      recorderRef.current?.cancel();
      recorderRef.current = null;
      stopAudio();
    };
  }, []);

  // Fetch and play the reminder in the recipient's language.
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/voice/reminder/${encodeURIComponent(reminderId)}`, {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) {
          // 503 / 502 / anything else: the sheet already shows the text and buttons.
          setPhase("off");
          return;
        }
        const speech = (await res.json()) as ReminderSpeechResponse;
        if (controller.signal.aborted) return;
        setSpokenText(speech.text);
        setPhase("ready");
        await playAudio(speech.audio);
      } catch {
        if (!controller.signal.aborted) setPhase("off");
      }
    })();
    return () => {
      controller.abort();
      stopAudio();
    };
  }, [reminderId, enabled]);

  const sendReply = useCallback(
    async (rec: Recording) => {
      setPhase("sending");
      try {
        const res = await fetch(`/api/voice/reply/${encodeURIComponent(reminderId)}`, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          body: audioFormData(rec, { durationMs: String(Math.round(rec.durationMs)) }),
        });
        const body = (await res.json().catch(() => ({}))) as ErrorBody & Partial<ReplyResponse>;
        if (!mountedRef.current) return;

        if (res.ok) {
          const result = body as ReplyResponse;
          setTranscript(result.transcript || null);
          setOutcome(outcomeText(result));
          setPhase("ready");
          if (result.intent !== "UNCLEAR") callbacksRef.current.onReminder(result.reminder);
          if (result.readBack) void playAudio(result.readBack.audio);
          return;
        }

        if (res.status === 409) {
          const acceptedBy = body.acceptedBy as { name?: unknown } | null | undefined;
          const name = acceptedBy && typeof acceptedBy.name === "string" ? acceptedBy.name : null;
          setOutcome(name ? `${name} is getting it` : typeof body.message === "string" ? body.message : "Someone else is getting it");
          if (name) callbacksRef.current.onConflict(reminderId, name);
          setPhase("ready");
          return;
        }

        if (isSarvamDown(res.status, body)) {
          // Voice went away mid-alert: keep the buttons, drop the mic, say nothing alarming.
          setPhase("off");
          return;
        }

        setOutcome(typeof body.message === "string" ? body.message : "Couldn't understand that. Use the buttons below.");
        setPhase("ready");
      } catch {
        if (!mountedRef.current) return;
        setOutcome("Couldn't send your answer. Use the buttons below.");
        setPhase("ready");
      }
    },
    [reminderId],
  );

  const toggleRecording = useCallback(() => {
    if (phase === "recording") {
      void recorderRef.current?.stop().catch(() => {});
      return;
    }
    if (phase !== "ready") return;

    stopAudio();
    setOutcome(null);
    setTranscript(null);
    void (async () => {
      try {
        const handle = await startRecording();
        if (!mountedRef.current) {
          handle.cancel();
          return;
        }
        recorderRef.current = handle;
        setPhase("recording");
        const rec = await handle.done;
        if (recorderRef.current !== handle) return;
        recorderRef.current = null;
        if (rec && mountedRef.current) await sendReply(rec);
      } catch (err) {
        if (!mountedRef.current) return;
        setOutcome(err instanceof RecorderError ? `${err.message} Use the buttons below.` : "Couldn't start the microphone.");
        setPhase("ready");
      }
    })();
  }, [phase, sendReply]);

  const active = enabled && phase !== "off";
  return { active, phase, spokenText, transcript, outcome, toggleRecording };
}

function MicGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-9 w-9 fill-none stroke-current" strokeWidth={2}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" strokeLinecap="round" />
      <path d="M12 18v3m-4 0h8" strokeLinecap="round" />
    </svg>
  );
}

/** Big 88px "Answer by voice" mic for the dark arrival sheet. */
export function AnswerByVoiceButton({ voice }: { voice: AlertVoice }) {
  if (!voice.active || voice.phase === "loading" || !isRecordingSupported()) return null;
  const recording = voice.phase === "recording";
  const sending = voice.phase === "sending";
  const label = recording ? "Listening… tap to stop" : sending ? "Thinking…" : "Answer by voice";

  return (
    <div className="flex flex-col items-center gap-2 pb-2">
      <button
        type="button"
        onClick={voice.toggleRecording}
        disabled={sending}
        aria-label={recording ? "Stop and send your answer" : "Answer by voice"}
        aria-pressed={recording}
        className={
          "relative inline-flex h-mic w-mic items-center justify-center rounded-full text-on-primary shadow-float transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-on-dark disabled:bg-primary-disabled " +
          (recording ? "bg-primary-active ring-4 ring-primary-disabled" : "bg-primary hover:bg-primary-active active:bg-primary-active")
        }
      >
        {recording && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-primary-disabled motion-safe:animate-ping motion-reduce:hidden"
          />
        )}
        <MicGlyph />
      </button>
      <span className="text-body-md font-semibold text-on-dark">{label}</span>
    </div>
  );
}
