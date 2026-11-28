import type { ChatMessage } from "../sarvam";

/**
 * The three prompts (ARCHITECTURE.md §7). Rule in every prompt: never invent a task, place or person
 * that wasn't said; return it in `missing` instead. Implemented in steps 5–7.
 */

export type ExtractErrandContext = {
  transcript: string;
  language: string;
  memberNames: string[];
  placeNames: string[];
};

export function extractErrandPrompt(ctx: ExtractErrandContext): ChatMessage[] {
  void ctx;
  throw new Error("not implemented");
}

export function classifyAnswerPrompt(transcript: string, draftJson: string): ChatMessage[] {
  void transcript;
  void draftJson;
  throw new Error("not implemented");
}

export function reminderTextPrompt(ctx: { task: string; placeName: string; recipientName: string; language: string }): ChatMessage[] {
  void ctx;
  throw new Error("not implemented");
}

export function classifyReplyPrompt(transcript: string, task: string): ChatMessage[] {
  void transcript;
  void task;
  throw new Error("not implemented");
}
