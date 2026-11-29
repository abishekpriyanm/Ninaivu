import type { ErrandDraft, ReminderView } from "../errands";
import type { PlaceResolution } from "../places";
import type { SpeechAudio } from "../sarvam";

/** Shared result types for the voice flows (Step 6: draft.ts, Step 7: remind.ts). */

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
