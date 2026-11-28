import { z } from "zod";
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

/** Real position → alerts for reminders at places whose radius contains it. */
export async function check(by: Actor, lat: number, lng: number): Promise<ArrivalAlert[]> {
  void by;
  void lat;
  void lng;
  throw new Error("not implemented");
}

/** Demo arrival at a Family place (as if standing at its centre) → alerts. Same rules as `check`. */
export async function simulate(by: Actor, placeId: string): Promise<ArrivalAlert[]> {
  void by;
  void placeId;
  throw new Error("not implemented");
}
