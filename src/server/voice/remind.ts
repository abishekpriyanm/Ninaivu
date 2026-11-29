import { DEFAULT_LANGUAGE, isLanguageCode, type LanguageCode } from "@/lib/languages";
import { prisma } from "../db";
import * as errands from "../errands";
import { ForbiddenError } from "../errors";
import { isSarvamEnabled, KeyNotSetError, speak, transcribe, type AudioInput } from "../sarvam";
import type { Actor } from "../types";
import type { ReminderSpeech, ReplyResult } from "./types";
import { classifyReply, writeReminderText } from "./understand";

/** Step 7 — speak the reminder on arrival and apply the recipient's voice reply. */

const SPEECH_CACHE_TTL_MS = 30 * 60 * 1000;
const SPEECH_CACHE_MAX_ENTRIES = 500;

type CachedSpeech = {
  value: ReminderSpeech;
  expiresAt: number;
};

const speechCache = new Map<string, CachedSpeech>();
const inFlightSpeech = new Map<string, Promise<ReminderSpeech>>();

/** Spoken follow-up when a voice reply intent is UNCLEAR, in the recipient's language. */
const UNCLEAR_PROMPTS: Record<LanguageCode, string> = {
  "bn-IN": "দুঃখিত, বুঝতে পারিনি। বলুন হ্যাঁ আনছি, অথবা কিনে নিয়েছি।",
  "en-IN": "Sorry, say yes I'll get it, or bought it.",
  "gu-IN": "માફ કરશો, સમજાયું નહીં. હા હું લઈ આવીશ, અથવા લઈ લીધું એમ કહો.",
  "hi-IN": "माफ़ कीजिए, समझ नहीं आया। हाँ ले आऊँगा, या ले लिया बोलिए।",
  "kn-IN": "ಕ್ಷಮಿಸಿ, ಅರ್ಥವಾಗಲಿಲ್ಲ. ಹೌದು ತರುತ್ತೇನೆ, ಅಥವಾ ತಗೊಂಡೆ ಎಂದು ಹೇಳಿ.",
  "ml-IN": "ക്ഷമിക്കണം, മനസ്സിലായില്ല. ശരി വാങ്ങിക്കൊണ്ടുവരാം, അല്ലെങ്കിൽ വാങ്ങി എന്ന് പറയൂ.",
  "mr-IN": "माफ करा, समजले नाही. हो आणतो, किंवा घेतले असे सांगा.",
  "od-IN": "କ୍ଷମା କରିବେ, ବୁଝିପାରିଲି ନାହିଁ। ହଁ ଆଣିବି, କିମ୍ବା କିଣିସାରିଛି କୁହନ୍ତୁ।",
  "pa-IN": "ਮਾਫ਼ ਕਰਨਾ, ਸਮਝ ਨਹੀਂ ਆਇਆ। ਹਾਂ ਲੈ ਆਵਾਂਗਾ, ਜਾਂ ਲੈ ਲਿਆ ਕਹੋ।",
  "ta-IN": "மன்னிக்கவும், புரியவில்லை. வாங்கிட்டு வரேன் அல்லது வாங்கிட்டேன் என்று சொல்லுங்கள்.",
  "te-IN": "క్షమించండి, అర్థం కాలేదు. అవును తెస్తాను, లేదా కొన్నాను అని చెప్పండి.",
};

/** Clears the in-memory reminder speech cache (used by tests). */
export function clearReminderSpeechCache(): void {
  speechCache.clear();
  inFlightSpeech.clear();
}

function getCachedSpeech(key: string, now: number): ReminderSpeech | null {
  const entry = speechCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    speechCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedSpeech(key: string, value: ReminderSpeech, now: number): void {
  if (speechCache.size >= SPEECH_CACHE_MAX_ENTRIES) {
    for (const [k, entry] of speechCache) {
      if (entry.expiresAt <= now) speechCache.delete(k);
    }
    while (speechCache.size >= SPEECH_CACHE_MAX_ENTRIES) {
      const oldest = speechCache.keys().next().value;
      if (oldest === undefined) break;
      speechCache.delete(oldest);
    }
  }
  speechCache.set(key, { value, expiresAt: now + SPEECH_CACHE_TTL_MS });
}

async function loadRecipient(by: Actor): Promise<{ id: string; name: string; language: LanguageCode }> {
  const member = await prisma.member.findFirst({
    where: { id: by.memberId, familyId: by.familyId },
    select: { id: true, name: true, language: true },
  });
  if (!member) {
    throw new ForbiddenError("Member does not belong to this family");
  }
  return {
    id: member.id,
    name: member.name,
    language: isLanguageCode(member.language) ? member.language : DEFAULT_LANGUAGE,
  };
}

/**
 * Generates (and caches for 30 min per reminder, recipient language, and status) the spoken
 * arrival reminder in the recipient's preferred language.
 */
export async function reminderSpeech(by: Actor, reminderId: string): Promise<ReminderSpeech> {
  const recipient = await loadRecipient(by);
  const reminder = await errands.get(reminderId, by);

  if (!isSarvamEnabled()) {
    throw new KeyNotSetError();
  }

  const cacheKey = `${reminder.id}:${recipient.language}:${reminder.status}`;
  const now = Date.now();
  const cached = getCachedSpeech(cacheKey, now);
  if (cached) return cached;

  const existing = inFlightSpeech.get(cacheKey);
  if (existing) return existing;

  const pending = (async () => {
    const { text } = await writeReminderText(
      reminder.task,
      reminder.place.name,
      recipient.language,
      recipient.name,
    );
    const audio = await speak(text, recipient.language);
    const speech: ReminderSpeech = { text, audio };
    setCachedSpeech(cacheKey, speech, Date.now());
    return speech;
  })().finally(() => {
    if (inFlightSpeech.get(cacheKey) === pending) {
      inFlightSpeech.delete(cacheKey);
    }
  });

  inFlightSpeech.set(cacheKey, pending);
  return pending;
}

/**
 * Transcribes the recipient's spoken reply, classifies its intent, and applies the matching
 * errand transition. Audio is passed straight through to Sarvam and never stored or logged.
 */
export async function replyFromAudio(by: Actor, reminderId: string, audio: AudioInput): Promise<ReplyResult> {
  const recipient = await loadRecipient(by);
  const current = await errands.get(reminderId, by);

  if (!isSarvamEnabled()) {
    throw new KeyNotSetError();
  }

  const { transcript } = await transcribe(audio);
  const cleanTranscript = transcript.trim();

  const intent = cleanTranscript ? (await classifyReply(cleanTranscript, current.task)).intent : "UNCLEAR";

  switch (intent) {
    case "ACCEPT":
      return {
        transcript: cleanTranscript,
        intent,
        reminder: await errands.accept(reminderId, by),
      };
    case "DONE":
      return {
        transcript: cleanTranscript,
        intent,
        reminder: await errands.complete(reminderId, by),
      };
    case "LATER":
      return {
        transcript: cleanTranscript,
        intent,
        reminder: await errands.snooze(reminderId, by),
      };
    case "DECLINE":
      return {
        transcript: cleanTranscript,
        intent,
        reminder: await errands.decline(reminderId, by),
      };
    case "UNCLEAR": {
      const text = UNCLEAR_PROMPTS[recipient.language];
      const followUpAudio = await speak(text, recipient.language);
      return {
        transcript: cleanTranscript,
        intent: "UNCLEAR",
        reminder: current,
        readBack: { text, audio: followUpAudio },
      };
    }
  }
}
