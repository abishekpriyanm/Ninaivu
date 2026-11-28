import { z } from "zod";

/**
 * The 11 languages Sarvam text-to-speech (bulbul) can speak.
 * A member's preferred language must be one of these, because reminders are spoken back.
 * Client-safe: no server imports.
 */
export const TTS_LANGUAGES = [
  { code: "bn-IN", name: "Bengali", nativeName: "বাংলা" },
  { code: "en-IN", name: "English", nativeName: "English" },
  { code: "gu-IN", name: "Gujarati", nativeName: "ગુજરાતી" },
  { code: "hi-IN", name: "Hindi", nativeName: "हिन्दी" },
  { code: "kn-IN", name: "Kannada", nativeName: "ಕನ್ನಡ" },
  { code: "ml-IN", name: "Malayalam", nativeName: "മലയാളം" },
  { code: "mr-IN", name: "Marathi", nativeName: "मराठी" },
  { code: "od-IN", name: "Odia", nativeName: "ଓଡ଼ିଆ" },
  { code: "pa-IN", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ" },
  { code: "ta-IN", name: "Tamil", nativeName: "தமிழ்" },
  { code: "te-IN", name: "Telugu", nativeName: "తెలుగు" },
] as const;

export type Language = (typeof TTS_LANGUAGES)[number];
export type LanguageCode = Language["code"];

export const LANGUAGE_CODES = TTS_LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]];

export const languageCodeSchema = z.enum(LANGUAGE_CODES);

export const DEFAULT_LANGUAGE: LanguageCode = "en-IN";

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === "string" && (LANGUAGE_CODES as readonly string[]).includes(value);
}

export function languageName(code: string): string {
  return TTS_LANGUAGES.find((l) => l.code === code)?.name ?? code;
}
