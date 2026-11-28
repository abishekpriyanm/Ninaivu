import type { ZodType } from "zod";
import type { LanguageCode } from "@/lib/languages";
import { sarvamConfig } from "./config";

/**
 * sarvam — server-only HTTP client for Sarvam AI (speech-to-text, chat, text-to-speech).
 * Endpoints, models and fields: TECH_STACK.md § Sarvam AI. Header: `api-subscription-key`.
 *
 * Every function throws KeyNotSetError when no key is configured; routes map that to
 * `503 { code: "SARVAM_KEY_NOT_SET" }` via `routeError` / `sarvamErrorResponse`.
 *
 * Step 5 implements the HTTP calls; the signatures below are the contract.
 */

export { KeyNotSetError, SarvamError, SARVAM_KEY_NOT_SET, isKeyNotSetError, keyNotSetResponse, sarvamErrorResponse } from "./errors";
export { isSarvamEnabled, sarvamModels, type SarvamModels } from "./config";

/** Recorded audio as received from the browser (MediaRecorder WebM/Opus is accepted as-is). */
export type AudioInput = {
  data: Uint8Array;
  /** e.g. "audio/webm;codecs=opus" */
  mime: string;
};

export type Transcription = {
  transcript: string;
  /** Detected BCP-47 code, e.g. "ta-IN". May be outside the 11 TTS languages. */
  languageCode: string | null;
  languageProbability: number | null;
};

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type ChatJsonOptions = {
  /** Name for the `response_format.json_schema` block, e.g. "errand_draft". */
  name: string;
  temperature?: number;
  maxTokens?: number;
};

/** Base64 WAV returned by text-to-speech, ready for an `<audio>` element. */
export type SpeechAudio = {
  base64: string;
  mime: "audio/wav";
};

/** Speech-to-text (`POST /speech-to-text`, model SARVAM_STT_MODEL). `langHint` omitted → auto-detect. */
export async function transcribe(audio: AudioInput, langHint?: string): Promise<Transcription> {
  sarvamConfig();
  void audio;
  void langHint;
  throw new Error("not implemented");
}

/**
 * Chat completion with `response_format: { type: "json_schema" }` (model SARVAM_LLM_MODEL),
 * then re-validated with `schema`. Throws SarvamError when the reply fails validation.
 */
export async function chatJson<T>(messages: ChatMessage[], schema: ZodType<T>, options: ChatJsonOptions): Promise<T> {
  sarvamConfig();
  void messages;
  void schema;
  void options;
  throw new Error("not implemented");
}

/** Text-to-speech (`POST /text-to-speech`, model SARVAM_TTS_MODEL, speaker SARVAM_TTS_SPEAKER). Max 2,500 chars. */
export async function speak(text: string, lang: LanguageCode): Promise<SpeechAudio> {
  sarvamConfig();
  void text;
  void lang;
  throw new Error("not implemented");
}
