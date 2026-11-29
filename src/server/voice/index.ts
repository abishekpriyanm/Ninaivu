/**
 * voice — turns audio into actions using `sarvam` + `errands` + `places`. Owns prompts and the confirm loop.
 * Every voice action ends in the same errands/places call a typed form makes.
 * Audio is discarded after transcription. Without a key every function throws KeyNotSetError (→ 503).
 *
 * Drafts live in memory keyed by draftId for DRAFT_TTL_MS; nothing is saved until confirmed.
 *
 * Files: draft.ts (Step 6: speak + confirm an errand), remind.ts (Step 7: spoken reminder + reply),
 * understand.ts (LLM calls), prompts.ts, schema.ts, types.ts.
 */

export { answerIntentSchema, reminderTextSchema, replyIntentSchema, type AnswerIntent, type ReplyIntent, type ReminderText } from "./schema";
export { classifyAnswer, classifyReply, understandErrand, writeReminderText, type FamilyContext } from "./understand";
export type { ConfirmResult, DraftResult, ReadBack, ReminderSpeech, ReplyResult } from "./types";
export { confirmFromAudio, draftFromAudio } from "./draft";
export { reminderSpeech, replyFromAudio } from "./remind";

// Limits live next to the code that enforces them.
export { MAX_AUDIO_BYTES, MAX_RECORDING_MS } from "./draft";
export { DRAFT_TTL_MS, MAX_CONFIRM_ATTEMPTS } from "./drafts";
