import { z } from "zod";
import { radiusSchema } from "../places";

/** LLM output schemas for the three voice prompts (ARCHITECTURE.md §7). ErrandDraft lives in errands/schema.ts. */

/** "Classify answer" — the speaker's reply to the read-back. */
export const answerIntentSchema = z.object({
  intent: z.enum(["YES", "NO", "CHANGE", "UNCLEAR"]),
  changes: z
    .object({
      radiusM: radiusSchema.optional(),
      assigneeName: z.string().trim().min(1).nullable().optional(),
      placeQuery: z.string().trim().min(1).optional(),
      task: z.string().trim().min(1).optional(),
    })
    .optional(),
});
export type AnswerIntent = z.infer<typeof answerIntentSchema>;

/** "Reminder" — the reminder written in the recipient's language. */
export const reminderTextSchema = z.object({
  text: z.string().trim().min(1).max(2500),
});
export type ReminderText = z.infer<typeof reminderTextSchema>;

/** "Reply" — the recipient's spoken answer to an arrival alert. */
export const replyIntentSchema = z.object({
  intent: z.enum(["ACCEPT", "DONE", "LATER", "DECLINE", "UNCLEAR"]),
});
export type ReplyIntent = z.infer<typeof replyIntentSchema>;
