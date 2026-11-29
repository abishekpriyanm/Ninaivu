import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../db";
import { AlreadyAcceptedError, ConflictError, ForbiddenError, NotFoundError } from "../errors";
import type { Actor } from "../types";
import {
  accept,
  canTransition,
  complete,
  create,
  decline,
  errandDraftSchema,
  get,
  isCompleteDraft,
  list,
  snooze,
} from "./index";

describe("errands transitions & draft schema (unit)", () => {
  it("enforces ALLOWED_TRANSITIONS via canTransition", () => {
    expect(canTransition("OPEN", "ACCEPTED")).toBe(true);
    expect(canTransition("OPEN", "DONE")).toBe(true);
    expect(canTransition("OPEN", "SNOOZED")).toBe(true);
    expect(canTransition("OPEN", "DECLINED")).toBe(true);
    expect(canTransition("ACCEPTED", "DONE")).toBe(true);
    expect(canTransition("ACCEPTED", "OPEN")).toBe(true);
    expect(canTransition("ACCEPTED", "SNOOZED")).toBe(false);
    expect(canTransition("ACCEPTED", "ACCEPTED")).toBe(false);
    expect(canTransition("SNOOZED", "OPEN")).toBe(true);
    expect(canTransition("SNOOZED", "ACCEPTED")).toBe(true);
    expect(canTransition("SNOOZED", "DONE")).toBe(true);
    expect(canTransition("SNOOZED", "DECLINED")).toBe(false);
    expect(canTransition("DONE", "OPEN")).toBe(false);
    expect(canTransition("DONE", "ACCEPTED")).toBe(false);
    expect(canTransition("DECLINED", "OPEN")).toBe(false);
    expect(canTransition("DECLINED", "ACCEPTED")).toBe(false);
  });

  it("validates ErrandDraft and rejects invented or mismatched missing fields", () => {
    const completeDraft = errandDraftSchema.parse({
      task: "buy an egg tray",
      taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
      placeQuery: "Pudupet",
      assigneeName: null,
      language: "ta-IN",
      missing: [],
    });
    expect(isCompleteDraft(completeDraft)).toBe(true);

    const incompleteDraft = errandDraftSchema.parse({
      task: "buy an egg tray",
      taskOriginal: "egg tray",
      placeQuery: "",
      assigneeName: "Appa",
      language: "ta-IN",
      missing: ["place"],
    });
    expect(isCompleteDraft(incompleteDraft)).toBe(false);

    // Reject empty field not listed in missing
    expect(() =>
      errandDraftSchema.parse({
        task: "",
        taskOriginal: "",
        placeQuery: "Pudupet",
        assigneeName: null,
        language: "en-IN",
        missing: [],
      }),
    ).toThrow();

    // Reject field listed in missing when filled in
    expect(() =>
      errandDraftSchema.parse({
        task: "buy milk",
        taskOriginal: "buy milk",
        placeQuery: "Pudupet",
        assigneeName: null,
        language: "en-IN",
        missing: ["place"],
      }),
    ).toThrow();
  });
});

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
if (!hasDb) {
  console.warn("[errands.test.ts] Skipping Postgres tests: DATABASE_URL is unset");
}

describe.skipIf(!hasDb)("errands (Postgres)", () => {
  const runId = randomUUID().slice(0, 8);
  const familyId = `test-fam-err-${runId}`;
  const otherFamilyId = `test-fam-err-other-${runId}`;
  const ammaId = `test-amma-${runId}`;
  const appaId = `test-appa-${runId}`;
  const didiId = `test-didi-${runId}`;
  const outsiderId = `test-outsider-${runId}`;
  const placeId = `test-place-${runId}`;
  const otherPlaceId = `test-other-place-${runId}`;

  const amma: Actor = { memberId: ammaId, familyId };
  const appa: Actor = { memberId: appaId, familyId };
  const didi: Actor = { memberId: didiId, familyId };
  const outsider: Actor = { memberId: outsiderId, familyId: otherFamilyId };

  beforeAll(async () => {
    await prisma.family.create({
      data: {
        id: familyId,
        name: "Test Errands Family",
        homeTown: "Chennai",
        homeLat: 13.0827,
        homeLng: 80.2707,
        inviteToken: `inv-${runId}-1`,
        members: {
          create: [
            { id: ammaId, name: "Amma", language: "ta-IN", isDemo: false },
            { id: appaId, name: "Appa", language: "ta-IN", isDemo: false },
            { id: didiId, name: "Didi", language: "hi-IN", isDemo: false },
          ],
        },
        places: {
          create: [{ id: placeId, name: "Pudupet", lat: 13.0713, lng: 80.2667, radiusM: 1000 }],
        },
      },
    });

    await prisma.family.create({
      data: {
        id: otherFamilyId,
        name: "Other Family",
        homeTown: "Madurai",
        homeLat: 9.9252,
        homeLng: 78.1198,
        inviteToken: `inv-${runId}-2`,
        members: {
          create: [{ id: outsiderId, name: "Stranger", language: "ta-IN", isDemo: false }],
        },
        places: {
          create: [{ id: otherPlaceId, name: "Anna Nagar", lat: 9.93, lng: 78.14, radiusM: 1000 }],
        },
      },
    });
  });

  afterAll(async () => {
    await prisma.family.deleteMany({ where: { id: { in: [familyId, otherFamilyId] } } });
    await prisma.$disconnect();
  });

  it("creates, lists, and scopes reminders strictly to the actor's family", async () => {
    const created = await create(
      { task: "buy an egg tray", placeId, assigneeId: null },
      amma,
    );

    expect(created.status).toBe("OPEN");
    expect(created.task).toBe("buy an egg tray");
    expect(created.taskOriginal).toBe("buy an egg tray");
    expect(created.language).toBe("ta-IN");
    expect(created.createdBy).toEqual({ id: ammaId, name: "Amma" });
    expect(created.assignee).toBeNull();
    expect(created.acceptedBy).toBeNull();
    expect(created.place.name).toBe("Pudupet");

    const loaded = await get(created.id, appa);
    expect(loaded.id).toBe(created.id);

    const familyList = await list(familyId);
    expect(familyList.some((r) => r.id === created.id)).toBe(true);

    // Cross-family access is rejected
    await expect(get(created.id, outsider)).rejects.toBeInstanceOf(NotFoundError);
    await expect(accept(created.id, outsider)).rejects.toBeInstanceOf(NotFoundError);
    await expect(create({ task: "milk", placeId: otherPlaceId, assigneeId: null }, amma)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(create({ task: "milk", placeId, assigneeId: outsiderId }, amma)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      create({ task: "milk", placeId, assigneeId: null }, { memberId: outsiderId, familyId }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("enforces first-accept-wins under two concurrent accepts and returns winner's name", async () => {
    const reminder = await create(
      { task: "buy filter coffee powder", placeId, assigneeId: null },
      amma,
    );

    const [resAppa, resDidi] = await Promise.allSettled([
      accept(reminder.id, appa),
      accept(reminder.id, didi),
    ]);

    const fulfilled = [resAppa, resDidi].filter((r) => r.status === "fulfilled");
    const rejected = [resAppa, resDidi].filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const winnerView = fulfilled[0].value;
    expect(winnerView.status).toBe("ACCEPTED");
    expect(winnerView.acceptedBy).not.toBeNull();

    const loserErr = rejected[0].reason;
    expect(loserErr).toBeInstanceOf(AlreadyAcceptedError);
    expect((loserErr as AlreadyAcceptedError).status).toBe(409);
    expect((loserErr as AlreadyAcceptedError).acceptedBy).toEqual(winnerView.acceptedBy);
    expect((loserErr as AlreadyAcceptedError).message).toBe(`${winnerView.acceptedBy!.name} is getting it`);

    // A sequential third accept also gets AlreadyAcceptedError with the same winner
    await expect(accept(reminder.id, amma)).rejects.toMatchObject({
      status: 409,
      code: "ALREADY_ACCEPTED",
      acceptedBy: winnerView.acceptedBy,
    });
  });

  it("supports allowed transitions and refuses disallowed ones", async () => {
    // OPEN -> ACCEPTED -> DONE
    const r1 = await create({ task: "buy bananas", placeId, assigneeId: appaId }, amma);
    const accepted = await accept(r1.id, appa);
    expect(accepted.status).toBe("ACCEPTED");
    expect(accepted.acceptedBy).toEqual({ id: appaId, name: "Appa" });

    // Only accepter can decline ACCEPTED -> OPEN
    await expect(decline(r1.id, didi)).rejects.toBeInstanceOf(ForbiddenError);
    // ACCEPTED -> SNOOZED is disallowed
    await expect(snooze(r1.id, appa)).rejects.toBeInstanceOf(ConflictError);

    // Accepter declines back to OPEN, then someone else can accept, then complete
    const reopened = await decline(r1.id, appa);
    expect(reopened.status).toBe("OPEN");
    expect(reopened.acceptedBy).toBeNull();

    const didiAccepted = await accept(r1.id, didi);
    expect(didiAccepted.acceptedBy).toEqual({ id: didiId, name: "Didi" });

    const done = await complete(r1.id, didi);
    expect(done.status).toBe("DONE");
    expect(done.acceptedBy).toEqual({ id: didiId, name: "Didi" });

    // DONE -> anything is refused
    await expect(accept(r1.id, appa)).rejects.toBeInstanceOf(ConflictError);
    await expect(complete(r1.id, appa)).rejects.toBeInstanceOf(ConflictError);
    await expect(decline(r1.id, appa)).rejects.toBeInstanceOf(ConflictError);
    await expect(snooze(r1.id, appa)).rejects.toBeInstanceOf(ConflictError);

    // OPEN -> DONE directly (without accepting first)
    const r2 = await create({ task: "drop parcel", placeId, assigneeId: null }, amma);
    const r2Done = await complete(r2.id, appa);
    expect(r2Done.status).toBe("DONE");

    // OPEN -> SNOOZED (active refuses decline/snooze; expired acts as OPEN again)
    const r3 = await create({ task: "check spectacles shop", placeId, assigneeId: null }, amma);
    const futureSnooze = await snooze(r3.id, appa, new Date(Date.now() + 60 * 60 * 1000));
    expect(futureSnooze.status).toBe("SNOOZED");
    await expect(decline(r3.id, appa)).rejects.toBeInstanceOf(ConflictError);
    await expect(snooze(r3.id, appa)).rejects.toBeInstanceOf(ConflictError);

    // Backdate snoozedUntil to past so it behaves as OPEN again
    await prisma.reminder.update({
      where: { id: r3.id },
      data: { snoozedUntil: new Date(Date.now() - 1000) },
    });
    const r3Expired = await get(r3.id, appa);
    expect(r3Expired.status).toBe("OPEN");
    const r3Declined = await decline(r3.id, appa);
    expect(r3Declined.status).toBe("DECLINED");
    await expect(accept(r3.id, amma)).rejects.toBeInstanceOf(ConflictError);
    await expect(complete(r3.id, amma)).rejects.toBeInstanceOf(ConflictError);
  });
});
