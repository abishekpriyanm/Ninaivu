import { KeyNotSetError } from "./errors";

/**
 * The ONLY place in the codebase that reads SARVAM_API_KEY (AGENT.md hard rule).
 * Values are read per call, so a key set on the host takes effect without a rebuild.
 */

export const SARVAM_BASE_URL = "https://api.sarvam.ai";

export type SarvamModels = {
  stt: string;
  llm: string;
  tts: string;
  ttsSpeaker: string;
};

export type SarvamConfig = SarvamModels & { apiKey: string };

function env(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
}

export function sarvamModels(): SarvamModels {
  return {
    stt: env("SARVAM_STT_MODEL", "saaras:v4"),
    llm: env("SARVAM_LLM_MODEL", "sarvam-105b"),
    tts: env("SARVAM_TTS_MODEL", "bulbul:v3"),
    ttsSpeaker: env("SARVAM_TTS_SPEAKER", "shubh"),
  };
}

/** True when a non-empty SARVAM_API_KEY is configured. Safe to expose as a boolean to the UI. */
export function isSarvamEnabled(): boolean {
  return Boolean(process.env.SARVAM_API_KEY?.trim());
}

/** Key + models for a Sarvam call. Throws KeyNotSetError in keyless mode. */
export function sarvamConfig(): SarvamConfig {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) throw new KeyNotSetError();
  return { apiKey, ...sarvamModels() };
}
