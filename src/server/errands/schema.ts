import { z } from "zod";
import { languageCodeSchema } from "@/lib/languages";

/**
 * ErrandDraft — the one shape for an errand (ARCHITECTURE.md §2, §7).
 * Voice (LLM extraction) and the typed form both produce it; it is validated here before anything is saved.
 *
 * Rule: errands are never invented. A field the speaker didn't say is left empty AND listed in `missing`;
 * the read-back then asks for it. A draft that lists a field as missing but fills it in (or leaves it empty
 * without listing it) is rejected.
 */

export const MISSING_FIELDS = ["task", "place"] as const;
export const missingFieldSchema = z.enum(MISSING_FIELDS);
export type MissingField = z.infer<typeof missingFieldSchema>;

export const errandDraftSchema = z
  .object({
    /** What to do, normalised in English, e.g. "buy an egg tray". "" when missing. */
    task: z.string().trim().max(200),
    /** The task in the speaker's own words/language, e.g. "ஒரு முட்டை ட்ரே வாங்கிட்டு வர". "" when missing. */
    taskOriginal: z.string().trim().max(500),
    /** Place as said, e.g. "Pudupet". Resolved later by places.resolve. "" when missing. */
    placeQuery: z.string().trim().max(200),
    /** A family member's name as said ("Appa"), or null for anyone in the family. */
    assigneeName: z.string().trim().min(1).max(100).nullable(),
    /** Speaker's language (one of the 11 TTS languages, so the read-back can be spoken). */
    language: languageCodeSchema,
    missing: z.array(missingFieldSchema).max(2),
  })
  .superRefine((d, ctx) => {
    if (new Set(d.missing).size !== d.missing.length) {
      ctx.addIssue({ code: "custom", path: ["missing"], message: "Duplicate entries in missing" });
    }
    const taskMissing = d.missing.includes("task");
    const placeMissing = d.missing.includes("place");
    if (taskMissing !== (d.task === "")) {
      ctx.addIssue({
        code: "custom",
        path: ["task"],
        message: taskMissing ? "task is listed as missing but has a value" : "task is empty but not listed in missing",
      });
    }
    if (taskMissing !== (d.taskOriginal === "")) {
      ctx.addIssue({
        code: "custom",
        path: ["taskOriginal"],
        message: taskMissing
          ? "taskOriginal is listed as missing but has a value"
          : "taskOriginal is empty but task is not missing",
      });
    }
    if (placeMissing !== (d.placeQuery === "")) {
      ctx.addIssue({
        code: "custom",
        path: ["placeQuery"],
        message: placeMissing
          ? "placeQuery is listed as missing but has a value"
          : "placeQuery is empty but not listed in missing",
      });
    }
  });

export type ErrandDraft = z.infer<typeof errandDraftSchema>;

/** True when nothing is missing and the draft can be resolved and saved. */
export function isCompleteDraft(d: ErrandDraft): boolean {
  return d.missing.length === 0;
}

/**
 * NewReminder — a resolved errand, ready for errands.create.
 * The typed form posts exactly this (POST /api/reminders); voice confirm builds it from a complete
 * ErrandDraft after places.resolve and assignee lookup.
 */
export const newReminderSchema = z.object({
  task: z.string().trim().min(1).max(200),
  /** Defaults to `task` for typed errands. */
  taskOriginal: z.string().trim().min(1).max(500).optional(),
  /** Raw speech-to-text transcript, voice errands only. */
  transcript: z.string().trim().max(2000).optional(),
  placeId: z.string().min(1),
  /** null = anyone in the family. */
  assigneeId: z.string().min(1).nullable(),
  /** Defaults to the creator's language. */
  language: languageCodeSchema.optional(),
});

export type NewReminder = z.infer<typeof newReminderSchema>;
