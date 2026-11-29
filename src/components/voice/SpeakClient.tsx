"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrandForm, type ErrandFormInitial } from "@/components/ErrandForm";
import { KeyBanner } from "@/components/KeyBanner";
import { ApiClientError, type ActiveMember, type MemberSummary, type PlaceItem, type ReminderItem } from "@/lib/api";
import { playAudio, stopAudio, unlockAudio } from "@/lib/audio";
import { languageName } from "@/lib/languages";
import {
  isRecordingSupported,
  MAX_RECORDING_MS,
  RecorderError,
  startRecording,
  type RecorderHandle,
  type Recording,
} from "@/lib/recorder";
import {
  postVoiceConfirm,
  postVoiceDraft,
  saveFamilyPlace,
  type PlaceSearchCandidate,
  type VoiceErrandDraft,
  type VoicePlaceResolution,
  type VoiceReadBack,
} from "./voiceApi";

type SpeakClientProps = {
  member: ActiveMember;
  familyName: string;
  homeTown: string;
  members: MemberSummary[];
  initialPlaces: PlaceItem[];
  sarvamEnabled: boolean;
  autostart: boolean;
};

type Phase = "idle" | "recording" | "processing" | "confirming" | "saved" | "cancelled" | "typed";
type RecordPurpose = "draft" | "confirm";

const MAX_RECORD_SECONDS = Math.round(MAX_RECORDING_MS / 1000);

function MicGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-9 w-9 fill-none stroke-current" strokeWidth={2}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" strokeLinecap="round" />
      <path d="M12 18v3m-4 0h8" strokeLinecap="round" />
    </svg>
  );
}

function StopGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8 fill-current">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}

function formatRadius(m: number): string {
  return m >= 1000 ? `${(m / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} km` : `${m} m`;
}

function formatSeconds(sec: number): string {
  const clamped = Math.max(0, Math.min(MAX_RECORD_SECONDS, sec));
  return `${String(clamped).padStart(2, "0")}s`;
}

function buildFormInitial(
  draft: VoiceErrandDraft | null,
  place: VoicePlaceResolution | null,
  members: MemberSummary[],
  places: PlaceItem[],
  chosenPlaceId?: string,
): ErrandFormInitial | undefined {
  if (!draft && !chosenPlaceId) return undefined;
  const task = draft ? draft.task || draft.taskOriginal || "" : "";
  let placeId = chosenPlaceId;
  if (!placeId && place?.kind === "family") {
    placeId = place.place.id;
  } else if (!placeId && draft?.placeQuery) {
    const target = draft.placeQuery.trim().toLowerCase();
    placeId = places.find((p) => p.name.toLowerCase() === target)?.id;
  }
  const assigneeId =
    draft?.assigneeName != null
      ? members.find((m) => m.name.toLowerCase() === draft.assigneeName!.toLowerCase())?.id ?? null
      : null;

  return {
    task,
    placeId,
    assigneeId,
  };
}

export function SpeakClient({
  member,
  familyName,
  homeTown,
  members,
  initialPlaces,
  sarvamEnabled,
  autostart,
}: SpeakClientProps) {
  const router = useRouter();

  const [places, setPlaces] = useState<PlaceItem[]>(initialPlaces);
  // The mic stays usable without a key: the recording is still POSTed and the 503 brings the typed form.
  const [phase, setPhase] = useState<Phase>("idle");
  const [recordPurpose, setRecordPurpose] = useState<RecordPurpose>("draft");
  const [keyMissing, setKeyMissing] = useState(!sarvamEnabled);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [draftId, setDraftId] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string>("");
  const [draft, setDraft] = useState<VoiceErrandDraft | null>(null);
  const [placeResolution, setPlaceResolution] = useState<VoicePlaceResolution | null>(null);
  const [readBack, setReadBack] = useState<VoiceReadBack | null>(null);
  const [savedReminder, setSavedReminder] = useState<ReminderItem | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [savingCandidateId, setSavingCandidateId] = useState<string | null>(null);
  const [autostartPrompt, setAutostartPrompt] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "neutral" | "error" } | null>(null);
  const [chosenPlaceId, setChosenPlaceId] = useState<string | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);

  const recorderRef = useRef<RecorderHandle | null>(null);
  const mountedRef = useRef(true);
  const playbackTokenRef = useRef(0);
  const autostartStartedRef = useRef(false);
  const draftIdRef = useRef<string | null>(null);
  const phaseRef = useRef<Phase>(phase);

  useEffect(() => {
    draftIdRef.current = draftId;
  }, [draftId]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const stopActiveMedia = useCallback(() => {
    playbackTokenRef.current += 1;
    stopAudio();
    setIsPlaying(false);
    if (recorderRef.current) {
      recorderRef.current.cancel();
      recorderRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopActiveMedia();
    };
  }, [stopActiveMedia]);

  // Tick elapsed seconds while recording.
  useEffect(() => {
    if (phase !== "recording") return;
    const startedAt = Date.now();
    const id = setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      setElapsedSec(Math.min(MAX_RECORD_SECONDS, sec));
    }, 200);
    return () => clearInterval(id);
  }, [phase]);

  const enterTypedFallback = useCallback(
    (msg?: string, tone: "neutral" | "error" = "neutral", markKeyMissing = false) => {
      stopActiveMedia();
      if (markKeyMissing) setKeyMissing(true);
      if (msg) setNotice({ text: msg, tone });
      setFormKey((k) => k + 1);
      setPhase("typed");
    },
    [stopActiveMedia],
  );

  const handleVoiceApiError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiClientError) {
        if (err.code === "SARVAM_KEY_NOT_SET" || err.status === 503) {
          enterTypedFallback(undefined, "neutral", true);
          return;
        }
        if (err.code === "SARVAM_UNAVAILABLE" || err.status === 502) {
          enterTypedFallback("Voice is unavailable right now. You can finish adding your errand below.", "error");
          return;
        }
        if (err.status === 404 || err.status === 403) {
          setDraftId(null);
          setNotice({ text: `${err.message} Tap the mic to start again.`, tone: "error" });
          setPhase("idle");
          return;
        }
        setNotice({ text: err.message, tone: "error" });
        setPhase(draftIdRef.current ? "confirming" : "idle");
        return;
      }
      setNotice({ text: "Could not send recording. Please try again or type your errand.", tone: "error" });
      setPhase(draftIdRef.current ? "confirming" : "idle");
    },
    [enterTypedFallback],
  );

  const beginRecordingRef = useRef<(purpose: RecordPurpose) => Promise<void>>(async () => {});

  const playAndMaybeAutoRecord = useCallback(
    async (rb: VoiceReadBack) => {
      const token = ++playbackTokenRef.current;
      setIsPlaying(true);
      const played = await playAudio(rb.audio);
      if (!mountedRef.current || playbackTokenRef.current !== token) return;
      setIsPlaying(false);
      if (played && phaseRef.current === "confirming" && isRecordingSupported()) {
        await beginRecordingRef.current("confirm");
      }
    },
    [],
  );

  const submitRecording = useCallback(
    async (rec: Recording, purpose: RecordPurpose) => {
      if (!mountedRef.current) return;
      setPhase("processing");
      setNotice(null);

      try {
        if (purpose === "draft" || !draftIdRef.current) {
          const res = await postVoiceDraft(rec);
          if (!mountedRef.current) return;
          setDraftId(res.draftId);
          draftIdRef.current = res.draftId;
          setTranscript(res.transcript);
          setDraft(res.draft);
          setPlaceResolution(res.place);
          setReadBack(res.readBack);
          setChosenPlaceId(undefined);
          setPhase("confirming");
          phaseRef.current = "confirming";
          void playAndMaybeAutoRecord(res.readBack);
          return;
        }

        const res = await postVoiceConfirm(draftIdRef.current, rec);
        if (!mountedRef.current) return;
        setTranscript(res.transcript);

        if (res.kind === "saved") {
          setSavedReminder(res.reminder);
          setDraftId(null);
          draftIdRef.current = null;
          setReadBack(null);
          setPhase("saved");
          return;
        }

        if (res.kind === "cancelled") {
          setDraftId(null);
          draftIdRef.current = null;
          setReadBack(null);
          setPhase("cancelled");
          return;
        }

        if (res.kind === "fallback") {
          setDraft(res.draft);
          setDraftId(null);
          draftIdRef.current = null;
          setReadBack(null);
          enterTypedFallback("Couldn't finish by voice. Review or complete your errand below.");
          return;
        }

        // res.kind === "updated"
        setDraftId(res.draftId);
        draftIdRef.current = res.draftId;
        setDraft(res.draft);
        setPlaceResolution(res.place);
        setReadBack(res.readBack);
        setPhase("confirming");
        phaseRef.current = "confirming";
        void playAndMaybeAutoRecord(res.readBack);
      } catch (err) {
        if (!mountedRef.current) return;
        handleVoiceApiError(err);
      }
    },
    [enterTypedFallback, handleVoiceApiError, playAndMaybeAutoRecord],
  );

  const beginRecording = useCallback(
    async (purpose: RecordPurpose) => {
      if (recorderRef.current) return;
      playbackTokenRef.current += 1;
      stopAudio();
      setIsPlaying(false);
      setAutostartPrompt(false);
      setNotice(null);

      if (!isRecordingSupported()) {
        enterTypedFallback("Voice recording isn't supported in this browser. Type your errand below.", "error");
        return;
      }

      try {
        const handle = await startRecording({ maxMs: MAX_RECORDING_MS });
        if (!mountedRef.current) {
          handle.cancel();
          return;
        }
        recorderRef.current = handle;
        setRecordPurpose(purpose);
        setElapsedSec(0);
        setPhase("recording");
        phaseRef.current = "recording";

        void handle.done.then((rec) => {
          if (recorderRef.current === handle) {
            recorderRef.current = null;
          }
          if (!rec || !mountedRef.current) return;
          void submitRecording(rec, purpose);
        });
      } catch (err) {
        if (!mountedRef.current) return;
        if (err instanceof RecorderError) {
          if (err.code === "PERMISSION_DENIED") {
            setNotice({
              text: "Microphone permission was denied. Allow mic access or type your errand below.",
              tone: "error",
            });
          } else {
            setNotice({ text: err.message, tone: "error" });
          }
        } else {
          setNotice({ text: "Could not start the microphone.", tone: "error" });
        }
        setPhase(draftIdRef.current ? "confirming" : "idle");
      }
    },
    [enterTypedFallback, submitRecording],
  );

  useEffect(() => {
    beginRecordingRef.current = beginRecording;
  }, [beginRecording]);

  // `/speak?autostart=1`: start recording immediately only when mic permission is already granted.
  useEffect(() => {
    if (!autostart || autostartStartedRef.current) return;
    autostartStartedRef.current = true;
    if (!sarvamEnabled) {
      // Voice is off: recording would only end in a 503, so go straight to the typed form.
      queueMicrotask(() => enterTypedFallback());
      return;
    }
    let active = true;

    const checkAndStart = async () => {
      if (!isRecordingSupported()) {
        if (active) enterTypedFallback("Voice recording isn't supported in this browser. Type your errand below.", "error");
        return;
      }
      try {
        if (!navigator.permissions?.query) {
          if (active) setAutostartPrompt(true);
          return;
        }
        const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
        if (!active) return;
        if (status.state === "granted") {
          await beginRecording("draft");
        } else {
          setAutostartPrompt(true);
        }
      } catch {
        if (active) setAutostartPrompt(true);
      }
    };

    void checkAndStart();
    return () => {
      active = false;
    };
  }, [autostart, sarvamEnabled, beginRecording, enterTypedFallback]);

  const handleMicTap = () => {
    void unlockAudio();
    if (phase === "recording") {
      void recorderRef.current?.stop();
      return;
    }
    const purpose: RecordPurpose = phase === "confirming" && draftId ? "confirm" : "draft";
    void beginRecording(purpose);
  };

  const handleReplay = () => {
    if (!readBack) return;
    void unlockAudio();
    void playAndMaybeAutoRecord(readBack);
  };

  const handlePickCandidate = async (candidate: PlaceSearchCandidate) => {
    if (savingCandidateId) return;
    void unlockAudio();
    stopActiveMedia();
    setSavingCandidateId(candidate.osmId);
    setNotice(null);
    try {
      const saved = await saveFamilyPlace({
        name: candidate.name,
        lat: candidate.lat,
        lng: candidate.lng,
        radiusM: 1000,
      });
      setPlaces((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [...prev, saved];
      });
      setChosenPlaceId(saved.id);
      setPlaceResolution({ kind: "family", place: saved });
      setDraftId(null);
      draftIdRef.current = null;
      setReadBack(null);
      setFormKey((k) => k + 1);
      setNotice({ text: `Selected ${saved.name} (${formatRadius(saved.radiusM)}). Review and save below.`, tone: "neutral" });
      setPhase("typed");
    } catch (err) {
      setNotice({
        text: err instanceof ApiClientError ? err.message : "Could not save selected place.",
        tone: "error",
      });
    } finally {
      setSavingCandidateId(null);
    }
  };

  const handleResetToSpeak = () => {
    stopActiveMedia();
    setDraftId(null);
    draftIdRef.current = null;
    setTranscript("");
    setDraft(null);
    setPlaceResolution(null);
    setReadBack(null);
    setSavedReminder(null);
    setChosenPlaceId(undefined);
    setNotice(null);
    setPhase("idle");
  };

  const initialForm = useMemo(
    () => buildFormInitial(draft, placeResolution, members, places, chosenPlaceId),
    [draft, placeResolution, members, places, chosenPlaceId],
  );

  const candidates =
    placeResolution?.kind === "candidates" && placeResolution.candidates.length > 1
      ? placeResolution.candidates.slice(0, 3)
      : [];

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
      <section className="flex flex-col gap-1">
        <h1 className="text-title-lg text-ink">Speak an errand</h1>
        <p className="text-body-md text-body">
          {familyName} · {homeTown} · Speaking as <strong className="font-semibold text-ink">{member.name}</strong> (
          {languageName(member.language)})
        </p>
      </section>

      {keyMissing && <KeyBanner />}

      {notice && (
        <div
          role="status"
          className={`rounded-lg bg-surface-strong px-4 py-3 text-body-md ${
            notice.tone === "error" ? "text-semantic-down" : "text-ink"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Always present aria-live region for transcript and spoken read-back text */}
      <section
        aria-live="polite"
        aria-label="Transcript and read-back"
        className={
          transcript || readBack
            ? "flex flex-col gap-3 rounded-xl border border-hairline bg-surface-card p-5"
            : "sr-only"
        }
      >
        {transcript && (
          <div className="flex flex-col gap-1">
            <span className="text-caption-strong uppercase tracking-wide text-body">You said</span>
            <p className="text-body-md text-ink">{transcript}</p>
          </div>
        )}
        {readBack && (
          <div className="flex flex-col gap-1 border-t border-hairline-soft pt-3">
            <span className="text-caption-strong uppercase tracking-wide text-body">Ninaivu</span>
            <p className="text-body-md text-ink">{readBack.text}</p>
          </div>
        )}
      </section>

      {phase === "saved" && savedReminder && (
        <section
          aria-labelledby="saved-heading"
          className="flex flex-col gap-5 rounded-xl border border-hairline bg-surface-card p-5"
        >
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-semantic-up" />
            <h2 id="saved-heading" className="text-title-md text-ink">
              Errand saved
            </h2>
          </div>

          <div className="flex flex-col gap-1">
            <p className="text-title-md text-ink">{savedReminder.task}</p>
            {savedReminder.taskOriginal && savedReminder.taskOriginal !== savedReminder.task && (
              <p className="text-body-md text-body">{savedReminder.taskOriginal}</p>
            )}
            <p className="text-body-md text-body">
              <span className="font-semibold text-ink">{savedReminder.place.name}</span>{" "}
              <span className="num">({formatRadius(savedReminder.place.radiusM)})</span>
              {" · "}
              <span>{savedReminder.assignee ? `For ${savedReminder.assignee.name}` : "Anyone"}</span>
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <Link
              href="/"
              className="inline-flex h-cta w-full items-center justify-center rounded-pill bg-primary px-8 text-button text-on-primary hover:bg-primary-active active:bg-primary-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Back to reminders
            </Link>
            {!keyMissing && (
              <button
                type="button"
                onClick={handleResetToSpeak}
                className="min-h-tap w-full rounded-pill bg-surface-strong px-5 text-button text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Speak another errand
              </button>
            )}
          </div>
        </section>
      )}

      {phase === "cancelled" && (
        <section className="flex flex-col gap-4 rounded-xl border border-hairline bg-surface-card p-5">
          <p className="text-title-md text-ink">Cancelled — nothing was saved.</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleResetToSpeak}
              className="h-cta flex-1 rounded-pill bg-primary px-6 text-button text-on-primary hover:bg-primary-active active:bg-primary-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Speak again
            </button>
            <Link
              href="/"
              className="inline-flex min-h-tap items-center justify-center rounded-pill bg-surface-strong px-5 text-button text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Back to reminders
            </Link>
          </div>
        </section>
      )}

      {(phase === "idle" || phase === "recording" || phase === "processing" || phase === "confirming") && (
        <section className="flex flex-col items-center gap-5 rounded-xl border border-hairline bg-surface-card p-5">
          {autostartPrompt && phase === "idle" && (
            <p className="text-center text-body-md font-semibold text-primary">
              Tap the microphone to allow access and start speaking.
            </p>
          )}

          {phase === "confirming" && draft && (
            <div className="w-full rounded-lg bg-surface-soft p-4">
              <div className="flex flex-col gap-1 text-body-md text-body">
                <p>
                  <strong className="font-semibold text-ink">Task:</strong>{" "}
                  {draft.task || <span className="text-semantic-down">Missing</span>}
                </p>
                <p>
                  <strong className="font-semibold text-ink">Place:</strong>{" "}
                  {placeResolution?.kind === "family" ? (
                    <>
                      {placeResolution.place.name}{" "}
                      <span className="num">({formatRadius(placeResolution.place.radiusM)})</span>
                    </>
                  ) : draft.placeQuery ? (
                    draft.placeQuery
                  ) : (
                    <span className="text-semantic-down">Missing</span>
                  )}
                </p>
                <p>
                  <strong className="font-semibold text-ink">Who:</strong> {draft.assigneeName ?? "Anyone"}
                </p>
              </div>
            </div>
          )}

          {phase === "confirming" && candidates.length > 0 && (
            <div className="flex w-full flex-col gap-2">
              <p className="text-title-sm text-ink">Or tap a matching place:</p>
              <div className="flex flex-col gap-2">
                {candidates.map((c, idx) => (
                  <button
                    key={c.osmId}
                    type="button"
                    disabled={savingCandidateId !== null}
                    onClick={() => void handlePickCandidate(c)}
                    className="flex min-h-tap w-full flex-col items-start gap-0.5 rounded-lg border border-hairline bg-canvas px-4 py-3 text-left hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60"
                  >
                    <span className="text-title-sm text-ink">
                      <span className="num">{idx + 1}.</span> {c.name}
                    </span>
                    <span className="text-body-sm text-body">{c.displayName}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col items-center gap-3 py-2">
            <button
              type="button"
              disabled={phase === "processing"}
              onClick={handleMicTap}
              aria-label={
                phase === "recording"
                  ? "Stop recording"
                  : phase === "confirming"
                    ? "Tap to answer"
                    : "Start recording"
              }
              className={
                "relative inline-flex h-mic w-mic items-center justify-center rounded-full shadow-float transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary disabled:bg-primary-disabled " +
                (phase === "recording"
                  ? "bg-primary-active text-on-primary ring-4 ring-primary-disabled"
                  : "bg-primary text-on-primary hover:bg-primary-active active:bg-primary-active")
              }
            >
              {phase === "recording" && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-2 rounded-full border-2 border-primary-disabled motion-safe:animate-ping motion-reduce:animate-none"
                />
              )}
              {phase === "recording" ? <StopGlyph /> : <MicGlyph />}
            </button>

            {phase === "recording" && (
              <div className="flex flex-col items-center gap-1">
                <span className="num text-number-display text-ink" aria-live="off">
                  {formatSeconds(elapsedSec)} <span className="text-body">/ {MAX_RECORD_SECONDS}s</span>
                </span>
                <span className="text-body-md font-semibold text-ink">
                  {recordPurpose === "confirm" ? "Listening for your answer… Tap to stop" : "Listening… Tap to stop"}
                </span>
              </div>
            )}

            {phase === "idle" && (
              <p className="text-center text-body-md text-body">
                {keyMissing
                  ? "Voice is off without a Sarvam key. Tap “Type instead” to add the errand."
                  : "Tap to speak in Tamil, Hindi, or English — what you need, where, and who should get it."}
              </p>
            )}

            {phase === "processing" && (
              <p aria-busy="true" className="text-center text-body-md font-semibold text-ink">
                {recordPurpose === "confirm" ? "Checking your answer…" : "Understanding your errand…"}
              </p>
            )}

            {phase === "confirming" && (
              <div className="flex flex-col items-center gap-2">
                <p className="text-center text-body-md font-semibold text-ink">
                  {isPlaying ? "Speaking read-back… Tap mic to answer now" : "Tap the mic to answer (Yes / No / Change)"}
                </p>
                {readBack && (
                  <button
                    type="button"
                    onClick={handleReplay}
                    className="min-h-tap px-3 text-button text-primary hover:text-primary-active focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    Play read-back again
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {phase === "typed" && (
        <div className="flex flex-col gap-4">
          {places.length === 0 && (
            <div className="rounded-lg bg-surface-strong px-4 py-3 text-body-sm text-ink">
              No Family places saved yet.{" "}
              <Link href="/places" className="font-semibold text-primary hover:text-primary-active">
                Add a place first
              </Link>
              .
            </div>
          )}
          <ErrandForm
            key={formKey}
            places={places}
            members={members}
            initial={initialForm}
            onClose={() => {
              if (!keyMissing) {
                handleResetToSpeak();
              } else {
                router.push("/");
              }
            }}
            onCreated={(created) => {
              setSavedReminder(created);
              setPhase("saved");
            }}
            onError={(msg) => setNotice({ text: msg, tone: "error" })}
          />
        </div>
      )}

      {/* "Type instead" secondary button always visible */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            if (phase !== "typed") enterTypedFallback();
          }}
          aria-pressed={phase === "typed"}
          className="min-h-tap rounded-pill bg-surface-strong px-5 text-button text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Type instead
        </button>
        {phase === "typed" && !keyMissing && (
          <button
            type="button"
            onClick={handleResetToSpeak}
            className="min-h-tap px-3 text-button text-primary hover:text-primary-active focus-visible:outline-2 focus-visible:outline-primary"
          >
            Use voice instead
          </button>
        )}
      </div>
    </main>
  );
}
