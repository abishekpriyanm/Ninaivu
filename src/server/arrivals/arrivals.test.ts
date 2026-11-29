import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../db";
import * as errands from "../errands";
import { NotFoundError } from "../errors";
import { EARTH_RADIUS_M } from "../geo";
import type { Actor } from "../types";
import { ARRIVAL_COOLDOWN_MS, check, simulate } from "./index";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
if (!hasDb) {
  console.warn("[arrivals.test.ts] Skipping Postgres tests: DATABASE_URL is unset");
}

function pointNorth(lat: number, lng: number, meters: number) {
  return {
    lat: lat + (meters / EARTH_RADIUS_M) * (180 / Math.PI),
    lng,
  };
}

describe.skipIf(!hasDb)("arrivals (Postgres)", () => {
  const runId = randomUUID().slice(0, 8);
  const familyId = `test-fam-arr-${runId}`;
  const otherFamilyId = `test-fam-arr-other-${runId}`;
  const ammaId = `test-arr-amma-${runId}`;
  const appaId = `test-arr-appa-${runId}`;
  const didiId = `test-arr-didi-${runId}`;
  const pudupetId = `test-arr-pudupet-${runId}`;
  const emptyPlaceId = `test-arr-empty-${runId}`;
  const otherPlaceId = `test-arr-other-place-${runId}`;

  const amma: Actor = { memberId: ammaId, familyId };
  const appa: Actor = { memberId: appaId, familyId };
  const didi: Actor = { memberId: didiId, familyId };

  const pudupetCoords = { lat: 13.0713, lng: 80.2667, radiusM: 1000 };
  const emptyCoords = { lat: 13.04, lng: 80.23, radiusM: 500 };

  beforeAll(async () => {
    await prisma.family.create({
      data: {
        id: familyId,
        name: "Test Arrivals Family",
        homeTown: "Chennai",
        homeLat: 13.0827,
        homeLng: 80.2707,
        inviteToken: `inv-arr-${runId}-1`,
        members: {
          create: [
            { id: ammaId, name: "Amma", language: "ta-IN", isDemo: false },
            { id: appaId, name: "Appa", language: "ta-IN", isDemo: false },
            { id: didiId, name: "Didi", language: "hi-IN", isDemo: false },
          ],
        },
        places: {
          create: [
            { id: pudupetId, name: "Pudupet", ...pudupetCoords },
            { id: emptyPlaceId, name: "Mylapore", ...emptyCoords },
          ],
        },
      },
    });

    await prisma.family.create({
      data: {
        id: otherFamilyId,
        name: "Other Family",
        homeTown: "Chennai",
        homeLat: 13.0827,
        homeLng: 80.2707,
        inviteToken: `inv-arr-${runId}-2`,
        places: {
          create: [{ id: otherPlaceId, name: "Guindy", lat: 13.01, lng: 80.22, radiusM: 1000 }],
        },
      },
    });
  });

  afterAll(async () => {
    await prisma.family.deleteMany({ where: { id: { in: [familyId, otherFamilyId] } } });
    await prisma.$disconnect();
  });

  it("returns no alerts when simulating at a place with no open reminders", async () => {
    const alerts = await simulate(appa, emptyPlaceId);
    expect(alerts).toEqual([]);
    const rows = await prisma.arrival.findMany({ where: { placeId: emptyPlaceId } });
    expect(rows).toHaveLength(0);
  });

  it("routes reminders to anyone vs named assignee and ignores non-open reminders", async () => {
    const rAnyone = await errands.create({ task: "buy an egg tray", placeId: pudupetId, assigneeId: null }, amma);
    const rAppaOnly = await errands.create({ task: "pick up spectacles", placeId: pudupetId, assigneeId: appaId }, amma);
    const rAlreadyAccepted = await errands.create({ task: "buy curd", placeId: pudupetId, assigneeId: null }, amma);
    await errands.accept(rAlreadyAccepted.id, amma);

    const appaAlerts = await simulate(appa, pudupetId);
    expect(appaAlerts.map((a) => a.reminderId).sort()).toEqual([rAnyone.id, rAppaOnly.id].sort());

    const didiAlerts = await simulate(didi, pudupetId);
    expect(didiAlerts.map((a) => a.reminderId)).toEqual([rAnyone.id]);

    // Clean up reminders/arrivals from this test so cooldown tests start fresh
    await prisma.reminder.deleteMany({ where: { familyId } });
  });

  it("enforces the 4 h cooldown and 2-per-day cap per member and reminder", async () => {
    const r = await errands.create({ task: "buy mangoes", placeId: pudupetId, assigneeId: null }, amma);

    // Use a fixed midday schedule (08:00 local) so +4h1m and +8h2m stay on the same calendar day
    const t0 = new Date(2026, 10, 29, 8, 0, 0, 0);

    // 1st alert at 08:00 → succeeds
    const first = await simulate(appa, pudupetId, t0);
    expect(first).toHaveLength(1);
    expect(first[0].reminderId).toBe(r.id);

    // Repeat within 4 h (3 h 59 m later) → suppressed by cooldown
    const withinCooldown = new Date(t0.getTime() + ARRIVAL_COOLDOWN_MS - 60_000);
    expect(await simulate(appa, pudupetId, withinCooldown)).toEqual([]);

    // 2nd alert after 4 h (4 h 01 m later, 12:01) → succeeds
    const t1 = new Date(t0.getTime() + ARRIVAL_COOLDOWN_MS + 60_000);
    const second = await simulate(appa, pudupetId, t1);
    expect(second).toHaveLength(1);

    // 3rd attempt even after another 4 h (16:02 same day) → blocked by 2-per-day cap!
    const t2 = new Date(t1.getTime() + ARRIVAL_COOLDOWN_MS + 60_000);
    expect(await simulate(appa, pudupetId, t2)).toEqual([]);

    // Next day (08:00 next morning) → cap resets and alerts again
    const nextDay = new Date(2026, 10, 30, 8, 0, 0, 0);
    const nextDayAlerts = await simulate(appa, pudupetId, nextDay);
    expect(nextDayAlerts).toHaveLength(1);

    // Another member (Didi) has an independent cooldown and cap
    const didiFirst = await simulate(didi, pudupetId, t0);
    expect(didiFirst).toHaveLength(1);

    await prisma.reminder.deleteMany({ where: { familyId } });
  });

  it("check(by, lat, lng) triggers inside radius, ignores outside, and wakes expired snoozes", async () => {
    const rOpen = await errands.create({ task: "buy coriander", placeId: pudupetId, assigneeId: null }, amma);
    const rSnoozedActive = await errands.create({ task: "buy ginger", placeId: pudupetId, assigneeId: null }, amma);
    const rSnoozedExpired = await errands.create({ task: "buy garlic", placeId: pudupetId, assigneeId: null }, amma);

    const t0 = new Date(2026, 10, 29, 12, 0, 0, 0);
    await errands.snooze(rSnoozedActive.id, appa, new Date(t0.getTime() + 60 * 60 * 1000));
    await errands.snooze(rSnoozedExpired.id, appa, new Date(t0.getTime() - 1000));

    // Outside Pudupet (1500 m north) -> no alerts
    const outsidePt = pointNorth(pudupetCoords.lat, pudupetCoords.lng, 1500);
    expect(await check(appa, outsidePt.lat, outsidePt.lng, t0)).toEqual([]);

    // Inside Pudupet (500 m north) -> alerts for rOpen and rSnoozedExpired (and wakes rSnoozedExpired to OPEN)
    const insidePt = pointNorth(pudupetCoords.lat, pudupetCoords.lng, 500);
    const alerts = await check(appa, insidePt.lat, insidePt.lng, t0);
    expect(alerts.map((a) => a.reminderId).sort()).toEqual([rOpen.id, rSnoozedExpired.id].sort());

    const woken = await errands.get(rSnoozedExpired.id, appa);
    expect(woken.status).toBe("OPEN");
    expect(woken.snoozedUntil).toBeNull();

    // Cross-family place cannot be simulated
    await expect(simulate(appa, otherPlaceId)).rejects.toBeInstanceOf(NotFoundError);

    await prisma.reminder.deleteMany({ where: { familyId } });
  });
});
