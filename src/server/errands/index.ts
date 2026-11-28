import type { ReminderStatus } from "@prisma/client";
import type { Actor, MemberRef } from "../types";
import type { NewReminder } from "./schema";

/**
 * errands — reminder lifecycle and status rules (ARCHITECTURE.md §4 "Reminder states").
 * Rules run on the server inside a transaction. First accept wins:
 *   UPDATE reminder SET status='ACCEPTED', acceptedById=$me WHERE id=$id AND status='OPEN'
 * zero rows → AlreadyAcceptedError → 409 { acceptedBy }.
 */

export {
  errandDraftSchema,
  newReminderSchema,
  isCompleteDraft,
  MISSING_FIELDS,
  type ErrandDraft,
  type MissingField,
  type NewReminder,
} from "./schema";

export type { ReminderStatus };

export const REMINDER_STATUSES = ["OPEN", "ACCEPTED", "DONE", "DECLINED", "SNOOZED"] as const satisfies readonly ReminderStatus[];

/** How long "remind me later" hides a reminder. */
export const SNOOZE_MS = 2 * 60 * 60 * 1000;

/**
 * Allowed status changes (ARCHITECTURE.md §4 state diagram).
 * DECLINED here means "the accepter gave it back": ACCEPTED → OPEN is done by `decline`, which
 * returns the reminder to OPEN; a DECLINED status is reserved for "nobody can buy it" (Could tier).
 */
export const ALLOWED_TRANSITIONS: Readonly<Record<ReminderStatus, readonly ReminderStatus[]>> = {
  OPEN: ["ACCEPTED", "DONE", "SNOOZED", "DECLINED"],
  ACCEPTED: ["DONE", "OPEN"],
  SNOOZED: ["OPEN", "ACCEPTED", "DONE"],
  DONE: [],
  DECLINED: [],
};

export function canTransition(from: ReminderStatus, to: ReminderStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/** A reminder as the UI shows it: names resolved, scoped to one family. */
export type ReminderView = {
  id: string;
  familyId: string;
  task: string;
  taskOriginal: string;
  transcript: string | null;
  status: ReminderStatus;
  language: string;
  place: { id: string; name: string; lat: number; lng: number; radiusM: number };
  createdBy: MemberRef;
  /** null = anyone in the family */
  assignee: MemberRef | null;
  acceptedBy: MemberRef | null;
  snoozedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Saves a resolved errand as an OPEN reminder in the actor's family. Validates placeId/assigneeId belong to it. */
export async function create(input: NewReminder, by: Actor): Promise<ReminderView> {
  void input;
  void by;
  throw new Error("not implemented");
}

/** All reminders of a family, newest first (polled every 3 s by the UI). */
export async function list(familyId: string): Promise<ReminderView[]> {
  void familyId;
  throw new Error("not implemented");
}

/** One reminder in the actor's family. Throws NotFoundError. */
export async function get(id: string, by: Actor): Promise<ReminderView> {
  void id;
  void by;
  throw new Error("not implemented");
}

/** OPEN → ACCEPTED, first accept wins. Throws AlreadyAcceptedError (409) if someone else got there first. */
export async function accept(id: string, by: Actor): Promise<ReminderView> {
  void id;
  void by;
  throw new Error("not implemented");
}

/** OPEN | ACCEPTED → DONE ("bought it"). */
export async function complete(id: string, by: Actor): Promise<ReminderView> {
  void id;
  void by;
  throw new Error("not implemented");
}

/** The accepter gives it back: ACCEPTED → OPEN (Could tier). */
export async function decline(id: string, by: Actor): Promise<ReminderView> {
  void id;
  void by;
  throw new Error("not implemented");
}

/** OPEN → SNOOZED until `until` (default now + SNOOZE_MS); treated as OPEN again after that (Could tier). */
export async function snooze(id: string, by: Actor, until?: Date): Promise<ReminderView> {
  void id;
  void by;
  void until;
  throw new Error("not implemented");
}
