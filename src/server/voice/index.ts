import type { ErrandDraft, ReminderView } from "../errands";
import type { PlaceResolution } from "../places";
import type { AudioInput, SpeechAudio } from "../sarvam";
import type { Actor } from "../types";

/**
 * voice — turns audio into actions using `sarvam` + `errands` + `places`. Owns prompts and the confirm loop.
 * Every voice action ends in the same errands/places call a typed form makes.
 * Audio is discarded after transcription. Without a key every function throws KeyNotSetError (→ 503).
 *
 * Drafts live in memory keyed by draftId for DRAFT_TTL_MS; nothing is saved until confirmed.
 */

export { answerIntentSchema, reminderTextSchema, replyIntentSchema, type AnswerIntent, type ReplyIntent, type ReminderText } from "./schema";
export { classifyAnswer, classifyReply, understandErrand, writeReminderText, type FamilyContext } from "./understand";

/** Recordings longer than this are rejected (Sarvam REST STT is for < 30 s). */
export const MAX_RECORDING_MS = 25_000;
export const DRAFT_TTL_MS = 10 * 60 * 1000;
/** After this many unclear answers, fall back to the pre-filled typed form. */
export const MAX_CONFIRM_ATTEMPTS = 2;

export type ReadBack = {
  /** Shown on screen too (every spoken message also appears as text). */
  text: string;
  audio: SpeechAudio;
};

/** POST /api/voice/draft */
export type DraftResult = {
  draftId: string;
  transcript: string;
  draft: ErrandDraft;
  place: PlaceResolution;
  readBack: ReadBack;
};

/** POST /api/voice/confirm */
export type ConfirmResult =
  | { kind: "saved"; reminder: ReminderView; transcript: string }
  | { kind: "updated"; draftId: string; transcript: string; draft: ErrandDraft; place: PlaceResolution; readBack: ReadBack }
  | { kind: "cancelled"; transcript: string }
  | { kind: "fallback"; transcript: string; draft: ErrandDraft };

/** GET /api/voice/reminder/:id */
export type ReminderSpeech = ReadBack;

/** POST /api/voice/reply/:id */
export type ReplyResult = {
  transcript: string;
  intent: "ACCEPT" | "DONE" | "LATER" | "DECLINE" | "UNCLEAR";
  reminder: ReminderView;
  /** Spoken follow-up when the intent was UNCLEAR. */
  readBack?: ReadBack;
};

export async function draftFromAudio(by: Actor, audio: AudioInput): Promise<DraftResult> {
  void by;
  void audio;
  throw new Error("not implemented");
}

export async function confirmFromAudio(by: Actor, draftId: string, audio: AudioInput): Promise<ConfirmResult> {
  void by;
  void draftId;
  void audio;
  throw new Error("not implemented");
}

export async function reminderSpeech(by: Actor, reminderId: string): Promise<ReminderSpeech> {
  void by;
  void reminderId;
  throw new Error("not implemented");
}

export async function replyFromAudio(by: Actor, reminderId: string, audio: AudioInput): Promise<ReplyResult> {
  void by;
  void reminderId;
  void audio;
  throw new Error("not implemented");
}
