import type { AudioInput } from "../sarvam";
import type { Actor } from "../types";
import type { ReminderSpeech, ReplyResult } from "./types";

/** Step 7 — speak the reminder on arrival and apply the recipient's voice reply. */

export async function reminderSpeech(by: Actor, reminderId: string): Promise<ReminderSpeech> {
  void by;
  void reminderId;
  throw new Error("not implemented");
}

export async function replyFromAudio(by: Actor, reminderId: string, audio: AudioInput): Promise<ReplyResult> {
  void by;
  void reminderId;
  void audio;
  throw new Error("not implemented");
}
