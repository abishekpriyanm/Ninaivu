import { z } from "zod";
import { DEFAULT_LANGUAGE, isLanguageCode, languageCodeSchema, type LanguageCode } from "@/lib/languages";
import { errandDraftSchema, missingFieldSchema, type ErrandDraft, type MissingField } from "../errands/schema";
import { chatJson } from "../sarvam";
import { classifyAnswerPrompt, classifyReplyPrompt, extractErrandPrompt, reminderTextPrompt } from "./prompts";
import {
  answerIntentSchema,
  reminderTextSchema,
  replyIntentSchema,
  type AnswerIntent,
  type ReminderText,
  type ReplyIntent,
} from "./schema";

/**
 * The LLM calls behind voice: understand an errand, classify a confirm answer, classify a reply,
 * write a reminder. Each one runs the prompt through `chatJson` and then re-applies the
 * "never invent" rules in code, because a model can still fill a field it was told to leave empty.
 * Without a key every function throws KeyNotSetError (→ 503).
 */

export type FamilyContext = { memberNames: string[]; placeNames: string[] };

/**
 * What the model is asked to fill: the ErrandDraft shape without its cross-field rules, so a reply that
 * breaks a rule (e.g. "place" in missing but a placeQuery set) is repaired below instead of retried.
 */
const rawErrandDraftSchema = z.object({
  task: z.string(),
  taskOriginal: z.string(),
  placeQuery: z.string(),
  assigneeName: z.string().nullable(),
  language: languageCodeSchema,
  missing: z.array(missingFieldSchema),
});
type RawErrandDraft = z.infer<typeof rawErrandDraftSchema>;

/** The exact member name for `name` (case- and space-insensitive), or null when it is not a family member. */
export function matchMember(name: string | null | undefined, memberNames: string[]): string | null {
  const key = normalise(name);
  if (!key) return null;
  return memberNames.find((m) => normalise(m) === key) ?? null;
}

function normalise(s: string | null | undefined): string {
  return (s ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Applies the errand rules to a model reply:
 * - an assignee who is not a family member becomes null (anyone);
 * - a field listed in `missing` is emptied, and an empty field is listed in `missing`;
 * - task and taskOriginal are missing together (one without the other is not a task).
 */
export function enforceDraftRules(raw: RawErrandDraft, ctx: FamilyContext, fallbackLanguage: LanguageCode): ErrandDraft {
  let task = raw.task.trim().slice(0, 200);
  let taskOriginal = raw.taskOriginal.trim().slice(0, 500);
  let placeQuery = raw.placeQuery.trim().slice(0, 200);

  const taskMissing = raw.missing.includes("task") || !task || !taskOriginal;
  const placeMissing = raw.missing.includes("place") || !placeQuery;
  if (taskMissing) task = taskOriginal = "";
  if (placeMissing) placeQuery = "";

  const missing: MissingField[] = [];
  if (taskMissing) missing.push("task");
  if (placeMissing) missing.push("place");

  return errandDraftSchema.parse({
    task,
    taskOriginal,
    placeQuery,
    assigneeName: matchMember(raw.assigneeName, ctx.memberNames),
    language: isLanguageCode(raw.language) ? raw.language : fallbackLanguage,
    missing,
  });
}

/** Transcript → ErrandDraft. `languageCode` is the speech-to-text detection (may be null or outside the 11). */
export async function understandErrand(
  transcript: string,
  languageCode: string | null,
  ctx: FamilyContext,
): Promise<ErrandDraft> {
  const fallback: LanguageCode = isLanguageCode(languageCode) ? languageCode : DEFAULT_LANGUAGE;
  const raw = await chatJson(
    extractErrandPrompt({ transcript, language: languageCode, memberNames: ctx.memberNames, placeNames: ctx.placeNames }),
    rawErrandDraftSchema,
    { name: "errand_draft", temperature: 0 },
  );
  return enforceDraftRules(raw, ctx, fallback);
}

/**
 * The speaker's answer to the read-back. With `memberNames`, a changed assignee who is not a family
 * member is dropped; a CHANGE with nothing left to change becomes UNCLEAR.
 */
export async function classifyAnswer(transcript: string, draft: ErrandDraft, memberNames?: string[]): Promise<AnswerIntent> {
  const result = await chatJson(classifyAnswerPrompt(transcript, JSON.stringify(draft), memberNames), answerIntentSchema, {
    name: "answer_intent",
    temperature: 0,
  });
  if (result.intent !== "CHANGE") return { intent: result.intent };

  const changes = { ...result.changes };
  if (changes.assigneeName !== undefined && changes.assigneeName !== null && memberNames) {
    const match = matchMember(changes.assigneeName, memberNames);
    if (match) changes.assigneeName = match;
    else delete changes.assigneeName;
  }
  const kept = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
  if (Object.keys(kept).length === 0) return { intent: "UNCLEAR" };
  return { intent: "CHANGE", changes: kept as AnswerIntent["changes"] };
}

/** The recipient's spoken answer to an arrival alert. */
export async function classifyReply(transcript: string, task?: string): Promise<ReplyIntent> {
  return chatJson(classifyReplyPrompt(transcript, task), replyIntentSchema, { name: "reply_intent", temperature: 0 });
}

/** The reminder text, written in the recipient's language, ready for `speak()`. */
export async function writeReminderText(
  task: string,
  placeName: string,
  language: LanguageCode,
  recipientName?: string,
): Promise<ReminderText> {
  return chatJson(reminderTextPrompt({ task, placeName, language, recipientName }), reminderTextSchema, {
    name: "reminder_text",
    temperature: 0.3,
  });
}
