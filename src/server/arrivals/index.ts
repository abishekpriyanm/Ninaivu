import { z } from "zod";
import { prisma, type Prisma } from "../db";
import { ForbiddenError, NotFoundError } from "../errors";
import { inside } from "../geo";
import type { Actor } from "../types";

/**
 * arrivals — radius check, dedupe and cooldown; returns alerts (ARCHITECTURE.md §5.2).
 * A position is used for one radius check and discarded — never stored. Only Arrival rows
 * (member, place, reminder, time) are written, for the cooldown.
 *
 * A reminder alerts a member when: it is OPEN (or SNOOZED past snoozedUntil), its place contains the
 * position, it is assigned to that member or to anyone, the member was not alerted for it in the last
 * ARRIVAL_COOLDOWN_MS, and fewer than ARRIVAL_DAILY_CAP alerts for it reached the member today.
 * The check + Arrival inserts run in one transaction.
 */

/** One alert per reminder per member per 4 hours. */
export const ARRIVAL_COOLDOWN_MS = 4 * 60 * 60 * 1000;
/** At most 2 alerts per reminder per member per day. */
export const ARRIVAL_DAILY_CAP = 2;

/** Body of POST /api/position. */
export const positionSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** Body of POST /api/arrivals/simulate. */
export const simulateArrivalSchema = z.object({
  placeId: z.string().min(1),
});

export type ArrivalAlert = {
  reminderId: string;
  placeId: string;
  placeName: string;
  task: string;
};

type PlaceCandidate = {
  id: string;
  name: string;
};

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

async function lockMemberInFamily(tx: Prisma.TransactionClient, by: Actor): Promise<void> {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Member"
    WHERE id = ${by.memberId} AND "familyId" = ${by.familyId}
    FOR UPDATE
  `;
  if (locked.length === 0) {
    throw new ForbiddenError("Member does not belong to this family");
  }
}

async function alertForPlaces(
  tx: Prisma.TransactionClient,
  by: Actor,
  places: PlaceCandidate[],
  now: Date,
): Promise<ArrivalAlert[]> {
  if (places.length === 0) return [];

  const placeIds = places.map((p) => p.id);
  const candidates = await tx.reminder.findMany({
    where: {
      familyId: by.familyId,
      placeId: { in: placeIds },
      AND: [
        {
          OR: [
            { status: "OPEN" },
            { status: "SNOOZED", snoozedUntil: { lte: now } },
          ],
        },
        {
          OR: [{ assigneeId: null }, { assigneeId: by.memberId }],
        },
      ],
    },
    select: {
      id: true,
      placeId: true,
      task: true,
      status: true,
      place: { select: { id: true, name: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  if (candidates.length === 0) return [];

  const cooldownSince = new Date(now.getTime() - ARRIVAL_COOLDOWN_MS);
  const todayStart = startOfDay(now);
  const earliest = cooldownSince < todayStart ? cooldownSince : todayStart;

  const recentArrivals = await tx.arrival.findMany({
    where: {
      memberId: by.memberId,
      reminderId: { in: candidates.map((c) => c.id) },
      createdAt: { gte: earliest },
    },
    select: { reminderId: true, createdAt: true },
  });

  const eligible = candidates.filter((candidate) => {
    const history = recentArrivals.filter((a) => a.reminderId === candidate.id);
    const inCooldown = history.some((a) => a.createdAt > cooldownSince);
    if (inCooldown) return false;
    const todayCount = history.filter((a) => a.createdAt >= todayStart).length;
    return todayCount < ARRIVAL_DAILY_CAP;
  });

  if (eligible.length === 0) return [];

  const expiredSnoozeIds = eligible.filter((r) => r.status === "SNOOZED").map((r) => r.id);
  if (expiredSnoozeIds.length > 0) {
    await tx.reminder.updateMany({
      where: { id: { in: expiredSnoozeIds }, familyId: by.familyId, status: "SNOOZED" },
      data: { status: "OPEN", snoozedUntil: null },
    });
  }

  await tx.arrival.createMany({
    data: eligible.map((r) => ({
      memberId: by.memberId,
      placeId: r.placeId,
      reminderId: r.id,
      createdAt: now,
    })),
  });

  return eligible.map((r) => ({
    reminderId: r.id,
    placeId: r.place.id,
    placeName: r.place.name,
    task: r.task,
  }));
}

/** Real position → alerts for reminders at places whose radius contains it. */
export async function check(by: Actor, lat: number, lng: number, now = new Date()): Promise<ArrivalAlert[]> {
  const point = positionSchema.parse({ lat, lng });
  return prisma.$transaction(async (tx) => {
    await lockMemberInFamily(tx, by);
    const familyPlaces = await tx.place.findMany({
      where: { familyId: by.familyId },
      select: { id: true, name: true, lat: true, lng: true, radiusM: true },
    });
    const matched = familyPlaces.filter((place) => inside(point, place));
    return alertForPlaces(tx, by, matched, now);
  });
}

/** Demo arrival at a Family place (as if standing at its centre) → alerts. Same rules as `check`. */
export async function simulate(by: Actor, placeId: string, now = new Date()): Promise<ArrivalAlert[]> {
  const parsed = simulateArrivalSchema.parse({ placeId });
  return prisma.$transaction(async (tx) => {
    await lockMemberInFamily(tx, by);
    const place = await tx.place.findFirst({
      where: { id: parsed.placeId, familyId: by.familyId },
      select: { id: true, name: true },
    });
    if (!place) {
      throw new NotFoundError("Place");
    }
    return alertForPlaces(tx, by, [place], now);
  });
}
