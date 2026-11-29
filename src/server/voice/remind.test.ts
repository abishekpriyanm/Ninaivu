import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../db";
import * as errands from "../errands";
import { AlreadyAcceptedError, NotFoundError } from "../errors";
import { KeyNotSetError, SarvamError } from "../sarvam";
import type { Actor } from "../types";
import { clearReminderSpeechCache, reminderSpeech, replyFromAudio } from "./remind";

const fetchMock = vi.fn<typeof fetch>();

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
if (!hasDb) {
  console.warn("[remind.test.ts] Skipping Postgres tests: DATABASE_URL is unset");
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockChat(content: unknown) {
  fetchMock.mockResolvedValueOnce(
    jsonResponse({
      choices: [{ message: { role: "assistant", content: JSON.stringify(content) } }],
    }),
  );
}

function mockStt(transcript: string, languageCode: string | null = "ta-IN") {
  fetchMock.mockResolvedValueOnce(
    jsonResponse({ transcript, language_code: languageCode, language_probability: 0.95 }),
  );
}

function mockTts(label: string) {
  const b64 = Buffer.from(`RIFF....WAVEfmt ${label}`).toString("base64");
  fetchMock.mockResolvedValueOnce(jsonResponse({ audios: [b64] }));
  return b64;
}

const dummyAudio = {
  data: new Uint8Array([1, 2, 3, 4]),
  mime: "audio/webm;codecs=opus",
};

describe.skipIf(!hasDb)("voice remind & reply (Postgres + stubbed Sarvam)", () => {
  const runId = randomUUID().slice(0, 8);
  const familyId = `test-fam-rem-${runId}`;
  const otherFamilyId = `test-fam-rem-other-${runId}`;
  const ammaId = `test-rem-amma-${runId}`;
  const appaId = `test-rem-appa-${runId}`;
  const didiId = `test-rem-didi-${runId}`;
  const outsiderId = `test-rem-outsider-${runId}`;
  const placeId = `test-rem-place-${runId}`;
  const otherPlaceId = `test-rem-other-place-${runId}`;

  const amma: Actor = { memberId: ammaId, familyId };
  const appa: Actor = { memberId: appaId, familyId };
  const didi: Actor = { memberId: didiId, familyId };
  const outsider: Actor = { memberId: outsiderId, familyId: otherFamilyId };

  beforeAll(async () => {
    await prisma.family.create({
      data: {
        id: familyId,
        name: "Test Remind Family",
        homeTown: "Chennai",
        homeLat: 13.0827,
        homeLng: 80.2707,
        inviteToken: `inv-rem-${runId}-1`,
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
        inviteToken: `inv-rem-${runId}-2`,
        members: {
          create: [{ id: outsiderId, name: "Stranger", language: "ta-IN", isDemo: false }],
        },
        places: {
          create: [{ id: otherPlaceId, name: "Anna Nagar", lat: 9.93, lng: 78.14, radiusM: 1000 }],
        },
      },
    });
  });

  beforeEach(() => {
    clearReminderSpeechCache();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("SARVAM_API_KEY", "test-sarvam-key");
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await prisma.reminder.deleteMany({ where: { familyId: { in: [familyId, otherFamilyId] } } });
  });

  afterAll(async () => {
    await prisma.family.deleteMany({ where: { id: { in: [familyId, otherFamilyId] } } });
    await prisma.$disconnect();
  });

  it("generates reminderSpeech in the recipient's language (Appa ta-IN, Didi hi-IN) and caches for 30 min", async () => {
    const reminder = await errands.create({ task: "buy an egg tray", placeId, assigneeId: null }, amma);

    const taText = "நீங்க புதுப்பேட்டை பக்கத்துல இருக்கீங்க. வீட்டுக்கு முட்டை ட்ரே வாங்கணும். வாங்கிட்டு வர முடியுமா?";
    mockChat({ text: taText });
    const taAudio = mockTts("tamil");

    const firstAppa = await reminderSpeech(appa, reminder.id);
    expect(firstAppa).toEqual({
      text: taText,
      audio: { base64: taAudio, mime: "audio/wav" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const taChatBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(taChatBody.messages[0].content).toContain("ta-IN (Tamil)");
    const taTtsBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(taTtsBody.language_code).toBe("ta-IN");

    // Repeated call for same (reminderId, language, status) hits cache and makes 0 Sarvam requests
    const secondAppa = await reminderSpeech(appa, reminder.id);
    expect(secondAppa).toEqual(firstAppa);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Different recipient language (Didi hi-IN) calls Sarvam in hi-IN
    const hiText = "आप पुदुपेट के पास हैं। घर के लिए अंडे की ट्रे लानी है। क्या आप ले आएँगी?";
    mockChat({ text: hiText });
    const hiAudio = mockTts("hindi");

    const firstDidi = await reminderSpeech(didi, reminder.id);
    expect(firstDidi).toEqual({
      text: hiText,
      audio: { base64: hiAudio, mime: "audio/wav" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const hiChatBody = JSON.parse(String(fetchMock.mock.calls[2][1]?.body));
    expect(hiChatBody.messages[0].content).toContain("hi-IN (Hindi)");
    const hiTtsBody = JSON.parse(String(fetchMock.mock.calls[3][1]?.body));
    expect(hiTtsBody.language_code).toBe("hi-IN");

    // Status change invalidates the cache key (reminderId, language, status)
    await errands.accept(reminder.id, appa);
    mockChat({ text: taText });
    mockTts("tamil-accepted");
    await reminderSpeech(appa, reminder.id);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it("expires cached speech after 30 minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T10:00:00Z"));

    const reminder = await errands.create({ task: "buy milk", placeId, assigneeId: null }, amma);
    mockChat({ text: "பால் வாங்குங்க" });
    mockTts("t1");
    await reminderSpeech(appa, reminder.id);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.setSystemTime(new Date("2026-11-29T10:31:00Z"));
    mockChat({ text: "பால் வாங்குங்க" });
    mockTts("t2");
    await reminderSpeech(appa, reminder.id);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("handles voice ACCEPT (Tamil) and sets status ACCEPTED by Appa", async () => {
    const reminder = await errands.create({ task: "buy an egg tray", placeId, assigneeId: null }, amma);

    mockStt("சரி, வாங்கிட்டு வரேன்", "ta-IN");
    mockChat({ intent: "ACCEPT" });

    const res = await replyFromAudio(appa, reminder.id, dummyAudio);
    expect(res.transcript).toBe("சரி, வாங்கிட்டு வரேன்");
    expect(res.intent).toBe("ACCEPT");
    expect(res.reminder.status).toBe("ACCEPTED");
    expect(res.reminder.acceptedBy).toEqual({ id: appaId, name: "Appa" });
    expect(res.readBack).toBeUndefined();

    const saved = await errands.get(reminder.id, amma);
    expect(saved.status).toBe("ACCEPTED");
    expect(saved.acceptedBy).toEqual({ id: appaId, name: "Appa" });
  });

  it("handles voice DONE (Hindi) and sets status DONE", async () => {
    const reminder = await errands.create({ task: "buy an egg tray", placeId, assigneeId: null }, amma);

    mockStt("वो ले आया", "hi-IN");
    mockChat({ intent: "DONE" });

    const res = await replyFromAudio(didi, reminder.id, dummyAudio);
    expect(res.transcript).toBe("वो ले आया");
    expect(res.intent).toBe("DONE");
    expect(res.reminder.status).toBe("DONE");

    const saved = await errands.get(reminder.id, amma);
    expect(saved.status).toBe("DONE");
  });

  it("handles voice LATER (snooze) and DECLINE", async () => {
    const r1 = await errands.create({ task: "buy coriander", placeId, assigneeId: null }, amma);
    mockStt("அப்புறமா", "ta-IN");
    mockChat({ intent: "LATER" });
    const snoozed = await replyFromAudio(appa, r1.id, dummyAudio);
    expect(snoozed.intent).toBe("LATER");
    expect(snoozed.reminder.status).toBe("SNOOZED");
    expect(snoozed.reminder.snoozedUntil).not.toBeNull();

    const r2 = await errands.create({ task: "buy curd", placeId, assigneeId: null }, amma);
    await errands.accept(r2.id, appa);
    mockStt("முடியாது", "ta-IN");
    mockChat({ intent: "DECLINE" });
    const returned = await replyFromAudio(appa, r2.id, dummyAudio);
    expect(returned.intent).toBe("DECLINE");
    expect(returned.reminder.status).toBe("OPEN");
    expect(returned.reminder.acceptedBy).toBeNull();
  });

  it("propagates AlreadyAcceptedError (409 with acceptedBy) when a second member accepts after the first", async () => {
    const reminder = await errands.create({ task: "buy filter coffee", placeId, assigneeId: null }, amma);

    mockStt("சரி, வாங்கிட்டு வரேன்", "ta-IN");
    mockChat({ intent: "ACCEPT" });
    await replyFromAudio(appa, reminder.id, dummyAudio);

    mockStt("हाँ ले आऊँगी", "hi-IN");
    mockChat({ intent: "ACCEPT" });

    const err = await replyFromAudio(didi, reminder.id, dummyAudio).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AlreadyAcceptedError);
    expect((err as AlreadyAcceptedError).status).toBe(409);
    expect((err as AlreadyAcceptedError).message).toBe("Appa is getting it");
    expect((err as AlreadyAcceptedError).acceptedBy).toEqual({ id: appaId, name: "Appa" });
  });

  it("keeps status unchanged and returns spoken readBack in recipient language on UNCLEAR", async () => {
    const reminder = await errands.create({ task: "buy bananas", placeId, assigneeId: null }, amma);

    mockStt("ஹலோ", "ta-IN");
    mockChat({ intent: "UNCLEAR" });
    const unclearAudio = mockTts("unclear-ta");

    const res = await replyFromAudio(appa, reminder.id, dummyAudio);
    expect(res.transcript).toBe("ஹலோ");
    expect(res.intent).toBe("UNCLEAR");
    expect(res.reminder.status).toBe("OPEN");
    expect(res.readBack).toBeDefined();
    expect(res.readBack!.text.length).toBeGreaterThan(0);
    expect(res.readBack!.audio).toEqual({ base64: unclearAudio, mime: "audio/wav" });

    const ttsBody = JSON.parse(String(fetchMock.mock.calls[2][1]?.body));
    expect(ttsBody.language_code).toBe("ta-IN");

    const unchanged = await errands.get(reminder.id, amma);
    expect(unchanged.status).toBe("OPEN");
  });

  it("rejects reminders from another family with NotFoundError (404) without calling Sarvam", async () => {
    const otherReminder = await errands.create({ task: "buy sweets", placeId: otherPlaceId, assigneeId: null }, outsider);

    await expect(reminderSpeech(appa, otherReminder.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(replyFromAudio(appa, otherReminder.id, dummyAudio)).rejects.toBeInstanceOf(NotFoundError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws KeyNotSetError when SARVAM_API_KEY is unset and SarvamError when Sarvam fails", async () => {
    const reminder = await errands.create({ task: "buy tea", placeId, assigneeId: null }, amma);

    vi.stubEnv("SARVAM_API_KEY", "");
    await expect(reminderSpeech(appa, reminder.id)).rejects.toBeInstanceOf(KeyNotSetError);
    await expect(replyFromAudio(appa, reminder.id, dummyAudio)).rejects.toBeInstanceOf(KeyNotSetError);
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv("SARVAM_API_KEY", "test-sarvam-key");
    fetchMock.mockResolvedValueOnce(new Response("upstream error", { status: 500 }));
    await expect(reminderSpeech(appa, reminder.id)).rejects.toBeInstanceOf(SarvamError);
  });
});
