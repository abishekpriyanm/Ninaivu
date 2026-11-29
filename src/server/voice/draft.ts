import type { AudioInput } from "../sarvam";
import type { Actor } from "../types";
import type { ConfirmResult, DraftResult } from "./types";

/** Step 6 — speak an errand and confirm it by voice. Drafts live in memory for DRAFT_TTL_MS. */

export async function draftFromAudio(by: Actor, audio: AudioInput): Promise<DraftResult> {
  void by;
  void audio;
  throw new Error("not implemented");
}

export async function confirmFromAudio(by: Actor, draftId: string, audio: AudioInput): Promise<ConfirmResult> {
  void by;
  void draftId;
  void audio;
  throw new Error("not implemented");
}
