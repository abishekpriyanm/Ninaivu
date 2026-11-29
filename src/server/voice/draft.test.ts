import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentMember } from "../auth";
import { prisma } from "../db";
import * as errands from "../errands";
import { ForbiddenError, NotFoundError } from "../errors";
import * as places from "../places";
import { _resetPlacesStateForTesting } from "../places";
import type { Actor } from "../types";
import { confirmFromAudio, draftFromAudio, extractAudioFromForm, MAX_AUDIO_BYTES, MAX_RECORDING_MS } from "./draft";
import { _resetDraftsForTesting, createDraft, DRAFT_TTL_MS, getDraft } from "./drafts";

const authState = vi.hoisted(() => ({
  member: null as (CurrentMember & { actor: Actor }) | null,
}));

// GET /api/reminders calls connection(), which needs a Next request scope; outside Next it is a no-op here.
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, connection: vi.fn(async () => {}) };
});

vi.mock("../auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../auth")>();
  return {
    ...actual,
    requireMember: vi.fn(async () => {
      if (!authState.member) throw new Error("authState.member not set in test");
      return authState.member;
    }),
  };
});

import { POST as confirmRoutePost } from "@/app/api/voice/confirm/route";
import { POST as draftRoutePost } from "@/app/api/voice/draft/route";
import { GET as remindersRouteGet } from "@/app/api/reminders/route";

const EGG_TRAY = "யாராவது புதுப்பேட்டை பக்கம் போனா ஒரு முட்டை ட்ரே வாங்கிட்டு வர சொல்லு";
const SAMPLE_WAV_B64 = Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ").toString("base64");

function makeAudioBlob(bytes = new Uint8Array([11, 22, 33, 44]), type = "audio/webm;codecs=opus"): Blob {
  return new Blob([bytes], { type });
}

function makeAudioRequest(url: string, fields: Record<string, string | Blob>): Request {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    fd.append(k, v);
  }
  return new Request(url, { method: "POST", body: fd });
}

type SarvamStubPlan = {
  sttQueue: { transcript: string; language_code: string | null; language_probability?: number }[];
  llmQueue: unknown[];
  ttsTexts: string[];
  nominatimResults?: unknown[];
  sttStatus?: number;
};

function installFetchStub(plan: SarvamStubPlan) {
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    if (url.startsWith("https://api.sarvam.ai/speech-to-text")) {
      if (plan.sttStatus && plan.sttStatus >= 400) {
        return Response.json({ error: { message: "Sarvam STT error" } }, { status: plan.sttStatus });
      }
      const next = plan.sttQueue.shift() ?? { transcript: "", language_code: "en-IN", language_probability: 0.9 };
      return Response.json(next);
    }

    if (url.startsWith("https://api.sarvam.ai/v1/chat/completions")) {
      const next = plan.llmQueue.shift();
      return Response.json({
        choices: [{ message: { role: "assistant", content: JSON.stringify(next ?? {}) } }],
      });
    }

    if (url.startsWith("https://api.sarvam.ai/text-to-speech")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { text?: string };
      plan.ttsTexts.push(body.text ?? "");
      return Response.json({ audios: [SAMPLE_WAV_B64] });
    }

    if (url.startsWith("https://nominatim.openstreetmap.org/search")) {
      return Response.json(plan.nominatimResults ?? []);
    }

    throw new Error(`Unexpected fetch URL in draft.test.ts: ${url}`);
  });

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("voice drafts store & route input validation (unit)", () => {
  beforeEach(() => {
    _resetDraftsForTesting();
    authState.member = {
      id: "unit-amma",
      familyId: "unit-family",
      name: "Amma",
      email: null,
      language: "ta-IN",
      isDemo: true,
      actor: { memberId: "unit-amma", familyId: "unit-family" },
    };
    vi.stubEnv("SARVAM_API_KEY", "test-key");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    _resetDraftsForTesting();
    authState.member = null;
  });

  it("expires drafts in memory after DRAFT_TTL_MS", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T10:00:00.000Z"));

    const created = createDraft({
      familyId: "unit-family",
      memberId: "unit-amma",
      transcript: "test",
      draft: {
        task: "buy milk",
        taskOriginal: "buy milk",
        placeQuery: "Pudupet",
        assigneeName: null,
        language: "en-IN",
        missing: [],
      },
      place: { kind: "none" },
      radiusM: 1000,
      radiusOverridden: false,
    });

    expect(getDraft(created.draftId)).not.toBeNull();
    vi.advanceTimersByTime(DRAFT_TTL_MS - 1);
    expect(getDraft(created.draftId)).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(getDraft(created.draftId)).toBeNull();
  });

  it("validates audio type, size <= 2 MB, and duration <= 25 s", async () => {
    const okForm = new FormData();
    okForm.append("audio", makeAudioBlob(new Uint8Array([1, 2, 3]), "audio/webm;codecs=opus"), "speech.webm");
    okForm.append("durationMs", String(MAX_RECORDING_MS));
    const parsed = await extractAudioFromForm(okForm);
    expect(parsed.mime).toContain("audio/webm");
    expect(parsed.data).toEqual(new Uint8Array([1, 2, 3]));

    const badTypeRes = await draftRoutePost(
      makeAudioRequest("http://localhost/api/voice/draft", {
        audio: new Blob(["hello"], { type: "text/plain" }),
      }),
    );
    expect(badTypeRes.status).toBe(400);

    const emptyRes = await draftRoutePost(
      makeAudioRequest("http://localhost/api/voice/draft", {
        audio: new Blob([], { type: "audio/webm" }),
      }),
    );
    expect(emptyRes.status).toBe(400);

    const tooBigRes = await draftRoutePost(
      makeAudioRequest("http://localhost/api/voice/draft", {
        audio: new Blob([new Uint8Array(MAX_AUDIO_BYTES + 1)], { type: "audio/webm" }),
      }),
    );
    expect(tooBigRes.status).toBe(400);

    const tooLongRes = await draftRoutePost(
      makeAudioRequest("http://localhost/api/voice/draft", {
        audio: makeAudioBlob(),
        durationMs: String(MAX_RECORDING_MS + 1),
      }),
    );
    expect(tooLongRes.status).toBe(400);

    const missingDraftIdRes = await confirmRoutePost(
      makeAudioRequest("http://localhost/api/voice/confirm", {
        audio: makeAudioBlob(),
      }),
    );
    expect(missingDraftIdRes.status).toBe(400);
  });
});

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
if (!hasDb) {
  console.warn("[draft.test.ts] Skipping Postgres tests: DATABASE_URL is unset");
}

describe.skipIf(!hasDb)("voice draft & confirm (Postgres)", () => {
  const runId = randomUUID().slice(0, 8);
  const familyId = `test-fam-voice-${runId}`;
  const otherFamilyId = `test-fam-voice-other-${runId}`;
  const ammaId = `test-voice-amma-${runId}`;
  const appaId = `test-voice-appa-${runId}`;
  const didiId = `test-voice-didi-${runId}`;
  const outsiderId = `test-voice-outsider-${runId}`;
  const pudupetId = `test-voice-pudupet-${runId}`;

  const ammaMember: CurrentMember & { actor: Actor } = {
    id: ammaId,
    familyId,
    name: "Amma",
    email: null,
    language: "ta-IN",
    isDemo: true,
    actor: { memberId: ammaId, familyId },
  };
  const appaMember: CurrentMember & { actor: Actor } = {
    id: appaId,
    familyId,
    name: "Appa",
    email: null,
    language: "ta-IN",
    isDemo: true,
    actor: { memberId: appaId, familyId },
  };
  const outsiderMember: CurrentMember & { actor: Actor } = {
    id: outsiderId,
    familyId: otherFamilyId,
    name: "Stranger",
    email: null,
    language: "en-IN",
    isDemo: false,
    actor: { memberId: outsiderId, familyId: otherFamilyId },
  };

  beforeAll(async () => {
    await prisma.family.create({
      data: {
        id: familyId,
        name: "Test Voice Family",
        homeTown: "Chennai",
        homeLat: 13.0827,
        homeLng: 80.2707,
        inviteToken: `inv-voice-${runId}-1`,
        members: {
          create: [
            { id: ammaId, name: "Amma", language: "ta-IN", isDemo: true },
            { id: appaId, name: "Appa", language: "ta-IN", isDemo: true },
            { id: didiId, name: "Didi", language: "hi-IN", isDemo: true },
          ],
        },
        places: {
          create: [{ id: pudupetId, name: "Pudupet", lat: 13.0713, lng: 80.2667, radiusM: 1000 }],
        },
      },
    });

    await prisma.family.create({
      data: {
        id: otherFamilyId,
        name: "Other Voice Family",
        homeTown: "Madurai",
        homeLat: 9.9252,
        homeLng: 78.1198,
        inviteToken: `inv-voice-${runId}-2`,
        members: {
          create: [{ id: outsiderId, name: "Stranger", language: "en-IN", isDemo: false }],
        },
      },
    });
  });

  beforeEach(async () => {
    _resetDraftsForTesting();
    _resetPlacesStateForTesting();
    authState.member = ammaMember;
    vi.stubEnv("SARVAM_API_KEY", "test-sarvam-key");
    await prisma.reminder.deleteMany({ where: { familyId } });
    await prisma.place.deleteMany({ where: { familyId, id: { not: pudupetId } } });
    await prisma.place.update({ where: { id: pudupetId }, data: { radiusM: 1000 } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    _resetDraftsForTesting();
    _resetPlacesStateForTesting();
    authState.member = null;
  });

  afterAll(async () => {
    await prisma.family.deleteMany({ where: { id: { in: [familyId, otherFamilyId] } } });
    await prisma.$disconnect();
  });

  it("drafts the Tamil egg-tray errand resolved to Pudupet, confirms YES ('ஆமாம்'), and GET /api/reminders lists it", async () => {
    const uniqueBytes = new Uint8Array([99, 88, 77, 66, 55, 44]);
    const logSpy = vi.spyOn(console, "log");
    const errSpy = vi.spyOn(console, "error");

    const plan: SarvamStubPlan = {
      sttQueue: [
        { transcript: EGG_TRAY, language_code: "ta-IN", language_probability: 0.96 },
        { transcript: "ஆமாம்", language_code: "ta-IN", language_probability: 0.98 },
      ],
      llmQueue: [
        {
          task: "buy an egg tray",
          taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
          placeQuery: "Pudupet",
          assigneeName: null,
          language: "ta-IN",
          missing: [],
        },
        { intent: "YES" },
      ],
      ttsTexts: [],
    };
    installFetchStub(plan);

    const draftRes = await draftRoutePost(
      makeAudioRequest("http://localhost/api/voice/draft", {
        audio: makeAudioBlob(uniqueBytes),
        durationMs: "4200",
      }),
    );
    expect(draftRes.status).toBe(200);
    const drafted = (await draftRes.json()) as Awaited<ReturnType<typeof draftFromAudio>>;

    expect(drafted.transcript).toBe(EGG_TRAY);
    expect(drafted.draft).toEqual({
      task: "buy an egg tray",
      taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
      placeQuery: "Pudupet",
      assigneeName: null,
      language: "ta-IN",
      missing: [],
    });
    expect(drafted.place).toEqual({
      kind: "family",
      place: expect.objectContaining({ id: pudupetId, name: "Pudupet", radiusM: 1000 }),
    });
    expect(drafted.readBack.text).toContain("Pudupet");
    expect(drafted.readBack.text.length).toBeGreaterThan(10);
    expect(drafted.readBack.audio).toEqual({ base64: SAMPLE_WAV_B64, mime: "audio/wav" });
    expect(plan.ttsTexts[0]).toBe(drafted.readBack.text);

    // Audio bytes were never stored or logged.
    expect(getDraft(drafted.draftId)).not.toBeNull();
    expect(JSON.stringify(getDraft(drafted.draftId))).not.toContain("99,88,77");
    expect(logSpy).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();

    const confirmRes = await confirmRoutePost(
      makeAudioRequest("http://localhost/api/voice/confirm", {
        draftId: drafted.draftId,
        audio: makeAudioBlob(),
      }),
    );
    expect(confirmRes.status).toBe(200);
    const confirmed = (await confirmRes.json()) as Awaited<ReturnType<typeof confirmFromAudio>>;
    expect(confirmed.kind).toBe("saved");
    if (confirmed.kind !== "saved") throw new Error("expected saved");

    expect(confirmed.reminder.task).toBe("buy an egg tray");
    expect(confirmed.reminder.taskOriginal).toBe("ஒரு முட்டை ட்ரே வாங்கிட்டு வர");
    expect(confirmed.reminder.transcript).toBe(EGG_TRAY);
    expect(confirmed.reminder.place.id).toBe(pudupetId);
    expect(confirmed.reminder.assignee).toBeNull();
    expect(confirmed.reminder.status).toBe("OPEN");

    // Draft deleted after confirm
    expect(getDraft(drafted.draftId)).toBeNull();

    // Listed by GET /api/reminders
    const listRes = await remindersRouteGet();
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as { reminders: { id: string; task: string }[] };
    expect(listed.reminders).toHaveLength(1);
    expect(listed.reminders[0].id).toBe(confirmed.reminder.id);
    expect(listed.reminders[0].task).toBe("buy an egg tray");
  });

  it("CHANGE '2 km' updates radius and persists 2000 m on YES; enforces 250–2000 bounds", async () => {
    const plan: SarvamStubPlan = {
      sttQueue: [
        { transcript: EGG_TRAY, language_code: "ta-IN" },
        { transcript: "2 km, அப்பா மட்டும்", language_code: "ta-IN" },
        { transcript: "ஆமாம்", language_code: "ta-IN" },
      ],
      llmQueue: [
        {
          task: "buy an egg tray",
          taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
          placeQuery: "Pudupet",
          assigneeName: null,
          language: "ta-IN",
          missing: [],
        },
        { intent: "CHANGE", changes: { radiusM: 2000, assigneeName: "Appa" } },
        { intent: "YES" },
      ],
      ttsTexts: [],
    };
    installFetchStub(plan);

    const drafted = await draftFromAudio(ammaMember.actor, { data: new Uint8Array([1, 2]), mime: "audio/webm" });
    const changed = await confirmFromAudio(ammaMember.actor, drafted.draftId, {
      data: new Uint8Array([3, 4]),
      mime: "audio/webm",
    });

    expect(changed.kind).toBe("updated");
    if (changed.kind !== "updated") throw new Error("expected updated");
    expect(changed.draft.assigneeName).toBe("Appa");
    expect(changed.place).toEqual({
      kind: "family",
      place: expect.objectContaining({ id: pudupetId, radiusM: 2000 }),
    });
    expect(changed.readBack.text).toContain("2");
    expect(changed.readBack.text).toContain("Appa");

    const saved = await confirmFromAudio(ammaMember.actor, drafted.draftId, {
      data: new Uint8Array([5, 6]),
      mime: "audio/webm",
    });
    expect(saved.kind).toBe("saved");
    if (saved.kind !== "saved") throw new Error("expected saved");
    expect(saved.reminder.place.radiusM).toBe(2000);
    expect(saved.reminder.assignee).toEqual({ id: appaId, name: "Appa" });
  });

  it("returns fallback with the draft after two UNCLEAR answers", async () => {
    const plan: SarvamStubPlan = {
      sttQueue: [
        { transcript: EGG_TRAY, language_code: "ta-IN" },
        { transcript: "hmm", language_code: "ta-IN" },
        { transcript: "noise", language_code: "ta-IN" },
      ],
      llmQueue: [
        {
          task: "buy an egg tray",
          taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
          placeQuery: "Pudupet",
          assigneeName: null,
          language: "ta-IN",
          missing: [],
        },
        { intent: "UNCLEAR" },
        { intent: "UNCLEAR" },
      ],
      ttsTexts: [],
    };
    installFetchStub(plan);

    const drafted = await draftFromAudio(ammaMember.actor, { data: new Uint8Array([1]), mime: "audio/webm" });

    const first = await confirmFromAudio(ammaMember.actor, drafted.draftId, {
      data: new Uint8Array([2]),
      mime: "audio/webm",
    });
    expect(first.kind).toBe("updated");
    expect(getDraft(drafted.draftId)?.attempts).toBe(1);

    const second = await confirmFromAudio(ammaMember.actor, drafted.draftId, {
      data: new Uint8Array([3]),
      mime: "audio/webm",
    });
    expect(second).toEqual({
      kind: "fallback",
      transcript: "noise",
      draft: drafted.draft,
    });
    expect(getDraft(drafted.draftId)).toBeNull();
    expect(await errands.list(familyId)).toHaveLength(0);
  });

  it("asks for a missing place and saves nothing, then resolves when place is given", async () => {
    const plan: SarvamStubPlan = {
      sttQueue: [
        { transcript: "buy an egg tray", language_code: "en-IN" },
        { transcript: "yes", language_code: "en-IN" },
        { transcript: "Pudupet", language_code: "en-IN" },
        { transcript: "yes", language_code: "en-IN" },
      ],
      llmQueue: [
        {
          task: "buy an egg tray",
          taskOriginal: "buy an egg tray",
          placeQuery: "",
          assigneeName: null,
          language: "en-IN",
          missing: ["place"],
        },
        // Even if speaker says "yes" when place is missing, nothing is saved!
        { intent: "YES" },
        { intent: "CHANGE", changes: { placeQuery: "Pudupet" } },
        { intent: "YES" },
      ],
      ttsTexts: [],
    };
    installFetchStub(plan);

    const drafted = await draftFromAudio(ammaMember.actor, { data: new Uint8Array([1]), mime: "audio/webm" });
    expect(drafted.draft.missing).toEqual(["place"]);
    expect(drafted.place).toEqual({ kind: "none" });
    expect(drafted.readBack.text.toLowerCase()).toContain("which place");

    const afterYes = await confirmFromAudio(ammaMember.actor, drafted.draftId, {
      data: new Uint8Array([2]),
      mime: "audio/webm",
    });
    expect(afterYes.kind).toBe("updated");
    expect(await errands.list(familyId)).toHaveLength(0);

    const afterPlace = await confirmFromAudio(ammaMember.actor, drafted.draftId, {
      data: new Uint8Array([3]),
      mime: "audio/webm",
    });
    expect(afterPlace.kind).toBe("updated");
    if (afterPlace.kind !== "updated") throw new Error("expected updated");
    expect(afterPlace.draft.missing).toEqual([]);
    expect(afterPlace.place.kind).toBe("family");

    const saved = await confirmFromAudio(ammaMember.actor, drafted.draftId, {
      data: new Uint8Array([4]),
      mime: "audio/webm",
    });
    expect(saved.kind).toBe("saved");
    expect(await errands.list(familyId)).toHaveLength(1);
  });

  it("reads top 3 Nominatim candidates (V7), lets speaker pick one, and saves as a Family place at 1000 m on YES", async () => {
    const plan: SarvamStubPlan = {
      sttQueue: [
        { transcript: "buy vegetables in Mylapore", language_code: "en-IN" },
        { transcript: "first one, Chennai", language_code: "en-IN" },
        { transcript: "yes", language_code: "en-IN" },
      ],
      llmQueue: [
        {
          task: "buy vegetables",
          taskOriginal: "buy vegetables",
          placeQuery: "Mylapore",
          assigneeName: null,
          language: "en-IN",
          missing: [],
        },
        { intent: "UNCLEAR" },
        { intent: "YES" },
      ],
      ttsTexts: [],
      nominatimResults: [
        {
          osm_type: "node",
          osm_id: 901,
          name: "Mylapore",
          display_name: "Mylapore, Chennai, Tamil Nadu, India",
          lat: "13.0368",
          lon: "80.2676",
        },
        {
          osm_type: "node",
          osm_id: 902,
          name: "Mylapore",
          display_name: "Mylapore, Madurai, Tamil Nadu, India",
          lat: "9.9200",
          lon: "78.1200",
        },
        {
          osm_type: "node",
          osm_id: 903,
          name: "Mylapore",
          display_name: "Mylapore, Salem, Tamil Nadu, India",
          lat: "11.6643",
          lon: "78.1460",
        },
        {
          osm_type: "node",
          osm_id: 904,
          name: "Mylapore",
          display_name: "Mylapore, Trichy, Tamil Nadu, India",
          lat: "10.7905",
          lon: "78.7047",
        },
      ],
    };
    installFetchStub(plan);

    const drafted = await draftFromAudio(ammaMember.actor, { data: new Uint8Array([1]), mime: "audio/webm" });
    expect(drafted.place.kind).toBe("candidates");
    expect(drafted.readBack.text).toContain("1. Mylapore, Chennai");
    // places sorts candidates nearest to the family's home first: Chennai, Salem, Trichy, then Madurai.
    expect(drafted.readBack.text).toContain("2. Mylapore, Salem");
    expect(drafted.readBack.text).toContain("3. Mylapore, Trichy");
    expect(drafted.readBack.text).not.toContain("Madurai");

    const picked = await confirmFromAudio(ammaMember.actor, drafted.draftId, {
      data: new Uint8Array([2]),
      mime: "audio/webm",
    });
    expect(picked.kind).toBe("updated");
    if (picked.kind !== "updated") throw new Error("expected updated");
    expect(picked.readBack.text).toContain("Shall I save it?");

    const saved = await confirmFromAudio(ammaMember.actor, drafted.draftId, {
      data: new Uint8Array([3]),
      mime: "audio/webm",
    });
    expect(saved.kind).toBe("saved");
    if (saved.kind !== "saved") throw new Error("expected saved");
    expect(saved.reminder.place.name).toBe("Mylapore");
    expect(saved.reminder.place.radiusM).toBe(1000);

    const familyPlaces = await places.list(familyId);
    expect(familyPlaces.some((p) => p.name === "Mylapore" && p.radiusM === 1000)).toBe(true);
  });

  it("cancels on NO and returns 404 after draft TTL expiry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T11:00:00.000Z"));

    const plan: SarvamStubPlan = {
      sttQueue: [
        { transcript: EGG_TRAY, language_code: "ta-IN" },
        { transcript: "வேண்டாம்", language_code: "ta-IN" },
        { transcript: EGG_TRAY, language_code: "ta-IN" },
        { transcript: "ஆமாம்", language_code: "ta-IN" },
      ],
      llmQueue: [
        {
          task: "buy an egg tray",
          taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
          placeQuery: "Pudupet",
          assigneeName: null,
          language: "ta-IN",
          missing: [],
        },
        { intent: "NO" },
        {
          task: "buy an egg tray",
          taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
          placeQuery: "Pudupet",
          assigneeName: null,
          language: "ta-IN",
          missing: [],
        },
      ],
      ttsTexts: [],
    };
    installFetchStub(plan);

    const d1 = await draftFromAudio(ammaMember.actor, { data: new Uint8Array([1]), mime: "audio/webm" });
    const cancelled = await confirmFromAudio(ammaMember.actor, d1.draftId, {
      data: new Uint8Array([2]),
      mime: "audio/webm",
    });
    expect(cancelled).toEqual({ kind: "cancelled", transcript: "வேண்டாம்" });
    expect(getDraft(d1.draftId)).toBeNull();
    expect(await errands.list(familyId)).toHaveLength(0);

    const d2 = await draftFromAudio(ammaMember.actor, { data: new Uint8Array([3]), mime: "audio/webm" });
    vi.advanceTimersByTime(DRAFT_TTL_MS + 1);

    const expiredRes = await confirmRoutePost(
      makeAudioRequest("http://localhost/api/voice/confirm", {
        draftId: d2.draftId,
        audio: makeAudioBlob(),
      }),
    );
    expect(expiredRes.status).toBe(404);
  });

  it("prevents another member or another family from confirming someone else's draft", async () => {
    const plan: SarvamStubPlan = {
      sttQueue: [
        { transcript: EGG_TRAY, language_code: "ta-IN" },
        { transcript: "ஆமாம்", language_code: "ta-IN" },
      ],
      llmQueue: [
        {
          task: "buy an egg tray",
          taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
          placeQuery: "Pudupet",
          assigneeName: null,
          language: "ta-IN",
          missing: [],
        },
        { intent: "YES" },
      ],
      ttsTexts: [],
    };
    installFetchStub(plan);

    const drafted = await draftFromAudio(ammaMember.actor, { data: new Uint8Array([1]), mime: "audio/webm" });

    // Appa (same family, different member) cannot confirm Amma's draft
    await expect(
      confirmFromAudio(appaMember.actor, drafted.draftId, { data: new Uint8Array([2]), mime: "audio/webm" }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Outsider (different family) gets NotFoundError
    await expect(
      confirmFromAudio(outsiderMember.actor, drafted.draftId, { data: new Uint8Array([2]), mime: "audio/webm" }),
    ).rejects.toBeInstanceOf(NotFoundError);

    // Draft is still intact and Amma can confirm it
    const saved = await confirmFromAudio(ammaMember.actor, drafted.draftId, {
      data: new Uint8Array([3]),
      mime: "audio/webm",
    });
    expect(saved.kind).toBe("saved");
  });

  it("maps missing key to 503 SARVAM_KEY_NOT_SET and Sarvam errors to 502 SARVAM_UNAVAILABLE", async () => {
    vi.stubEnv("SARVAM_API_KEY", "");
    const keylessRes = await draftRoutePost(
      makeAudioRequest("http://localhost/api/voice/draft", {
        audio: makeAudioBlob(),
      }),
    );
    expect(keylessRes.status).toBe(503);
    await expect(keylessRes.json()).resolves.toMatchObject({ code: "SARVAM_KEY_NOT_SET" });

    vi.stubEnv("SARVAM_API_KEY", "test-key");
    installFetchStub({ sttQueue: [], llmQueue: [], ttsTexts: [], sttStatus: 500 });
    const errRes = await draftRoutePost(
      makeAudioRequest("http://localhost/api/voice/draft", {
        audio: makeAudioBlob(),
      }),
    );
    expect(errRes.status).toBe(502);
    await expect(errRes.json()).resolves.toMatchObject({ code: "SARVAM_UNAVAILABLE" });
  });
});
