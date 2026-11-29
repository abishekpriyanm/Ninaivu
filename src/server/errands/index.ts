import type { ReminderStatus } from "@prisma/client";
import { prisma, type Prisma } from "../db";
import { AlreadyAcceptedError, ConflictError, ForbiddenError, NotFoundError } from "../errors";
import type { Actor, MemberRef } from "../types";
import { newReminderSchema, type NewReminder } from "./schema";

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

const reminderInclude = {
  place: { select: { id: true, name: true, lat: true, lng: true, radiusM: true } },
  createdBy: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true } },
  acceptedBy: { select: { id: true, name: true } },
} satisfies Prisma.ReminderInclude;

type ReminderRow = Prisma.ReminderGetPayload<{ include: typeof reminderInclude }>;

function effectiveStatus(row: Pick<ReminderRow, "status" | "snoozedUntil">, now: Date): ReminderStatus {
  if (row.status === "SNOOZED" && row.snoozedUntil && row.snoozedUntil <= now) {
    return "OPEN";
  }
  return row.status;
}

function toReminderView(row: ReminderRow, now = new Date()): ReminderView {
  const status = effectiveStatus(row, now);
  return {
    id: row.id,
    familyId: row.familyId,
    task: row.task,
    taskOriginal: row.taskOriginal,
    transcript: row.transcript,
    status,
    language: row.language,
    place: row.place,
    createdBy: row.createdBy,
    assignee: row.assignee,
    acceptedBy: row.acceptedBy,
    snoozedUntil: status === "SNOOZED" ? row.snoozedUntil : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function requireActorMember(tx: Prisma.TransactionClient, by: Actor): Promise<{ id: string; language: string }> {
  const member = await tx.member.findFirst({
    where: { id: by.memberId, familyId: by.familyId },
    select: { id: true, language: true },
  });
  if (!member) {
    throw new ForbiddenError("Member does not belong to this family");
  }
  return member;
}

async function fetchReminderOrThrow(tx: Prisma.TransactionClient, id: string, familyId: string): Promise<ReminderRow> {
  const row = await tx.reminder.findFirst({
    where: { id, familyId },
    include: reminderInclude,
  });
  if (!row) {
    throw new NotFoundError("Reminder");
  }
  return row;
}

/** Saves a resolved errand as an OPEN reminder in the actor's family. Validates placeId/assigneeId belong to it. */
export async function create(input: NewReminder, by: Actor): Promise<ReminderView> {
  const data = newReminderSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const creator = await requireActorMember(tx, by);

    const place = await tx.place.findFirst({
      where: { id: data.placeId, familyId: by.familyId },
      select: { id: true },
    });
    if (!place) {
      throw new NotFoundError("Place");
    }

    if (data.assigneeId !== null) {
      const assignee = await tx.member.findFirst({
        where: { id: data.assigneeId, familyId: by.familyId },
        select: { id: true },
      });
      if (!assignee) {
        throw new NotFoundError("Assignee");
      }
    }

    const row = await tx.reminder.create({
      data: {
        familyId: by.familyId,
        createdById: by.memberId,
        placeId: data.placeId,
        assigneeId: data.assigneeId,
        task: data.task,
        taskOriginal: data.taskOriginal ?? data.task,
        transcript: data.transcript ?? null,
        status: "OPEN",
        language: data.language ?? creator.language,
      },
      include: reminderInclude,
    });
    return toReminderView(row);
  });
}

/** All reminders of a family, newest first (polled every 3 s by the UI). */
export async function list(familyId: string): Promise<ReminderView[]> {
  const now = new Date();
  const rows = await prisma.reminder.findMany({
    where: { familyId },
    include: reminderInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return rows.map((row) => toReminderView(row, now));
}

/** One reminder in the actor's family. Throws NotFoundError. */
export async function get(id: string, by: Actor): Promise<ReminderView> {
  const row = await prisma.reminder.findFirst({
    where: { id, familyId: by.familyId },
    include: reminderInclude,
  });
  if (!row) {
    throw new NotFoundError("Reminder");
  }
  return toReminderView(row);
}

/** OPEN → ACCEPTED, first accept wins. Throws AlreadyAcceptedError (409) if someone else got there first. */
export async function accept(id: string, by: Actor): Promise<ReminderView> {
  return prisma.$transaction(async (tx) => {
    await requireActorMember(tx, by);
    const now = new Date();
    const existing = await fetchReminderOrThrow(tx, id, by.familyId);
    const currentStatus = effectiveStatus(existing, now);

    if (currentStatus === "ACCEPTED") {
      throw new AlreadyAcceptedError(existing.acceptedBy);
    }
    if (!canTransition(currentStatus, "ACCEPTED")) {
      throw new ConflictError("INVALID_TRANSITION", `Cannot accept a ${currentStatus.toLowerCase()} reminder`);
    }

    const updated = await tx.reminder.updateMany({
      where: { id, familyId: by.familyId, status: existing.status },
      data: { status: "ACCEPTED", acceptedById: by.memberId, snoozedUntil: null },
    });

    if (updated.count === 0) {
      const latest = await fetchReminderOrThrow(tx, id, by.familyId);
      if (latest.status === "ACCEPTED") {
        throw new AlreadyAcceptedError(latest.acceptedBy);
      }
      throw new ConflictError("INVALID_TRANSITION", `Cannot accept a ${latest.status.toLowerCase()} reminder`);
    }

    const saved = await fetchReminderOrThrow(tx, id, by.familyId);
    return toReminderView(saved, now);
  });
}

/** OPEN | ACCEPTED → DONE ("bought it"). */
export async function complete(id: string, by: Actor): Promise<ReminderView> {
  return prisma.$transaction(async (tx) => {
    await requireActorMember(tx, by);
    const now = new Date();
    const existing = await fetchReminderOrThrow(tx, id, by.familyId);
    const currentStatus = effectiveStatus(existing, now);

    if (!canTransition(currentStatus, "DONE")) {
      throw new ConflictError("INVALID_TRANSITION", `Cannot mark a ${currentStatus.toLowerCase()} reminder as done`);
    }

    const updated = await tx.reminder.updateMany({
      where: { id, familyId: by.familyId, status: existing.status },
      data: { status: "DONE", snoozedUntil: null },
    });
    if (updated.count === 0) {
      throw new ConflictError("INVALID_TRANSITION", "Reminder status changed concurrently");
    }

    const saved = await fetchReminderOrThrow(tx, id, by.familyId);
    return toReminderView(saved, now);
  });
}

/** The accepter gives it back: ACCEPTED → OPEN (or OPEN → DECLINED when nobody can buy it). */
export async function decline(id: string, by: Actor): Promise<ReminderView> {
  return prisma.$transaction(async (tx) => {
    await requireActorMember(tx, by);
    const now = new Date();
    const existing = await fetchReminderOrThrow(tx, id, by.familyId);
    const currentStatus = effectiveStatus(existing, now);

    if (currentStatus === "ACCEPTED") {
      if (existing.acceptedById !== by.memberId) {
        throw new ForbiddenError("Only the member who accepted can decline it");
      }
      if (!canTransition(currentStatus, "OPEN")) {
        throw new ConflictError("INVALID_TRANSITION", `Cannot decline a ${currentStatus.toLowerCase()} reminder`);
      }
      const updated = await tx.reminder.updateMany({
        where: { id, familyId: by.familyId, status: "ACCEPTED", acceptedById: by.memberId },
        data: { status: "OPEN", acceptedById: null },
      });
      if (updated.count === 0) {
        throw new ConflictError("INVALID_TRANSITION", "Reminder status changed concurrently");
      }
    } else {
      if (!canTransition(currentStatus, "DECLINED")) {
        throw new ConflictError("INVALID_TRANSITION", `Cannot decline a ${currentStatus.toLowerCase()} reminder`);
      }
      const updated = await tx.reminder.updateMany({
        where: { id, familyId: by.familyId, status: existing.status },
        data: { status: "DECLINED", snoozedUntil: null },
      });
      if (updated.count === 0) {
        throw new ConflictError("INVALID_TRANSITION", "Reminder status changed concurrently");
      }
    }

    const saved = await fetchReminderOrThrow(tx, id, by.familyId);
    return toReminderView(saved, now);
  });
}

/** OPEN → SNOOZED until `until` (default now + SNOOZE_MS); treated as OPEN again after that (Could tier). */
export async function snooze(id: string, by: Actor, until?: Date): Promise<ReminderView> {
  return prisma.$transaction(async (tx) => {
    await requireActorMember(tx, by);
    const now = new Date();
    const existing = await fetchReminderOrThrow(tx, id, by.familyId);
    const currentStatus = effectiveStatus(existing, now);

    if (!canTransition(currentStatus, "SNOOZED")) {
      throw new ConflictError("INVALID_TRANSITION", `Cannot snooze a ${currentStatus.toLowerCase()} reminder`);
    }

    const snoozedUntil = until ?? new Date(now.getTime() + SNOOZE_MS);
    const updated = await tx.reminder.updateMany({
      where: { id, familyId: by.familyId, status: existing.status },
      data: { status: "SNOOZED", snoozedUntil },
    });
    if (updated.count === 0) {
      throw new ConflictError("INVALID_TRANSITION", "Reminder status changed concurrently");
    }

    const saved = await fetchReminderOrThrow(tx, id, by.familyId);
    return toReminderView(saved, now);
  });
}
