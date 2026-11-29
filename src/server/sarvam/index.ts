import type { ZodType } from "zod";
import type { LanguageCode } from "@/lib/languages";
import {
  chatReplySchema,
  extractJsonText,
  jsonSchemaFor,
  parseReply,
  sarvamFetch,
  sttReplySchema,
  ttsReplySchema,
} from "./client";
import { sarvamConfig } from "./config";
import { SarvamError } from "./errors";

/**
 * sarvam — server-only HTTP client for Sarvam AI (speech-to-text, chat, text-to-speech).
 * Endpoints, models and fields: TECH_STACK.md § Sarvam AI. Header: `api-subscription-key`.
 *
 * Every function throws KeyNotSetError when no key is configured; routes map that to
 * `503 { code: "SARVAM_KEY_NOT_SET" }` via `routeError` / `sarvamErrorResponse`.
 *
 * Every call has a 20 s timeout; failures throw SarvamError(message, status). The key is never logged.
 */

export { KeyNotSetError, SarvamError, SARVAM_KEY_NOT_SET, SARVAM_UNAVAILABLE, isKeyNotSetError, keyNotSetResponse, sarvamErrorResponse } from "./errors";
export { isSarvamEnabled, sarvamModels, type SarvamModels } from "./config";
export { SARVAM_TIMEOUT_MS, extractJsonText } from "./client";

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
  /** Sarvam `reasoning_effort`; default "low" (fast, short replies). null turns reasoning off. */
  reasoningEffort?: "none" | "low" | "medium" | "high" | "max" | null;
};

/** Base64 WAV returned by text-to-speech, ready for an `<audio>` element. */
export type SpeechAudio = {
  base64: string;
  mime: "audio/wav";
};

/** Speech-to-text (`POST /speech-to-text`, model SARVAM_STT_MODEL). `langHint` omitted → auto-detect. */
export async function transcribe(audio: AudioInput, langHint?: string): Promise<Transcription> {
  const cfg = sarvamConfig();
  // Sarvam rejects MIME parameters ("audio/webm; codecs=opus" → 400 Invalid file type), so send the base type only.
  const mime = audio.mime.split(";")[0].trim().toLowerCase() || "application/octet-stream";
  const form = new FormData();
  // Copy into a fresh ArrayBuffer so the Blob never sees a SharedArrayBuffer-backed view.
  const bytes = new Uint8Array(audio.data.byteLength);
  bytes.set(audio.data);
  form.append("file", new Blob([bytes], { type: mime }), `audio.${audioExtension(mime)}`);
  form.append("model", cfg.stt);
  form.append("language_code", langHint?.trim() || "unknown");

  const reply = parseReply("/speech-to-text", sttReplySchema, await sarvamFetch(cfg, "/speech-to-text", form, false));
  return {
    transcript: reply.transcript.trim(),
    languageCode: reply.language_code ?? null,
    languageProbability: reply.language_probability ?? null,
  };
}

function audioExtension(mime: string): string {
  const sub = mime.split(";")[0].split("/")[1]?.toLowerCase() ?? "";
  const known: Record<string, string> = {
    webm: "webm",
    ogg: "ogg",
    opus: "opus",
    wav: "wav",
    "x-wav": "wav",
    wave: "wav",
    mpeg: "mp3",
    mp3: "mp3",
    mp4: "m4a",
    "x-m4a": "m4a",
    m4a: "m4a",
    aac: "aac",
    flac: "flac",
  };
  return known[sub] ?? "webm";
}

/**
 * Chat completion with `response_format: { type: "json_schema" }` (model SARVAM_LLM_MODEL),
 * then re-validated with `schema`. A reply that is not valid JSON for the schema is retried once
 * (with the error fed back); a second failure throws SarvamError.
 */
export async function chatJson<T>(messages: ChatMessage[], schema: ZodType<T>, options: ChatJsonOptions): Promise<T> {
  const cfg = sarvamConfig();
  const responseFormat = {
    type: "json_schema",
    json_schema: { name: options.name, schema: jsonSchemaFor(schema) },
  };

  let convo = messages;
  let lastProblem = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const body = JSON.stringify({
      model: cfg.llm,
      messages: convo,
      temperature: options.temperature ?? 0.2,
      max_tokens: options.maxTokens ?? 2048,
      reasoning_effort: options.reasoningEffort === undefined ? "low" : options.reasoningEffort,
      response_format: responseFormat,
    });
    const data = await sarvamFetch(cfg, CHAT_PATH, body, true);
    const content = parseReply(CHAT_PATH, chatReplySchema, data).choices[0].message.content ?? "";

    const result = parseJsonReply(content, schema);
    if (result.ok) return result.value;
    lastProblem = result.problem;
    convo = [
      ...messages,
      { role: "assistant", content: content.slice(0, 4000) },
      {
        role: "user",
        content: `Your reply was not valid (${result.problem}). Reply again with only one JSON object that matches the schema. No other text.`,
      },
    ];
  }
  throw new SarvamError(`Sarvam ${CHAT_PATH} gave an invalid ${options.name} twice: ${lastProblem}`.slice(0, 300));
}

const CHAT_PATH = "/v1/chat/completions";

function parseJsonReply<T>(content: string, schema: ZodType<T>): { ok: true; value: T } | { ok: false; problem: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonText(content));
  } catch {
    return { ok: false, problem: "not JSON" };
  }
  const r = schema.safeParse(parsed);
  if (r.success) return { ok: true, value: r.data };
  const issues = r.error.issues
    .slice(0, 3)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
  return { ok: false, problem: `schema mismatch — ${issues}` };
}

/** Text-to-speech (`POST /text-to-speech`, model SARVAM_TTS_MODEL, speaker SARVAM_TTS_SPEAKER). Max 2,500 chars. */
export async function speak(text: string, lang: LanguageCode): Promise<SpeechAudio> {
  const cfg = sarvamConfig();
  const clean = text.trim();
  if (!clean) throw new SarvamError("Nothing to speak");
  if (clean.length > MAX_TTS_CHARS) throw new SarvamError(`Text too long to speak (${clean.length} > ${MAX_TTS_CHARS} chars)`);

  const body = JSON.stringify({
    text: clean,
    language_code: lang,
    model: cfg.tts,
    speaker: cfg.ttsSpeaker.toLowerCase(),
    output_audio_codec: "wav",
  });
  const reply = parseReply("/text-to-speech", ttsReplySchema, await sarvamFetch(cfg, "/text-to-speech", body, true));
  return { base64: reply.audios[0], mime: "audio/wav" };
}

/** Sarvam text-to-speech limit per request. */
export const MAX_TTS_CHARS = 2500;
