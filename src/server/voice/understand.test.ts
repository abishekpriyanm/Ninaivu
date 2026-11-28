import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeyNotSetError } from "../sarvam";
import { classifyAnswer, classifyReply, understandErrand, writeReminderText } from "./understand";

const fetchMock = vi.fn<typeof fetch>();

/** The demo family (src/server/demo.ts). */
const ctx = { memberNames: ["Amma", "Appa", "Abishek", "Didi"], placeNames: ["Pudupet"] };

const EGG_TRAY = "யாராவது புதுப்பேட்டை பக்கம் போனா ஒரு முட்டை ட்ரே வாங்கிட்டு வர சொல்லு";

function llmReturns(...contents: unknown[]) {
  for (const c of contents) {
    fetchMock.mockResolvedValueOnce(
      Response.json({ choices: [{ message: { role: "assistant", content: typeof c === "string" ? c : JSON.stringify(c) } }] }),
    );
  }
}

function sentMessages(n = 0): { role: string; content: string }[] {
  return JSON.parse(String(fetchMock.mock.calls[n][1]?.body)).messages;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("SARVAM_API_KEY", "test-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("understandErrand", () => {
  it("maps the Tamil egg-tray sentence to task egg tray / place Pudupet / anyone / ta-IN", async () => {
    llmReturns({
      task: "buy an egg tray",
      taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
      placeQuery: "Pudupet",
      assigneeName: null,
      language: "ta-IN",
      missing: [],
    });

    const draft = await understandErrand(EGG_TRAY, "ta-IN", ctx);

    expect(draft).toEqual({
      task: "buy an egg tray",
      taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
      placeQuery: "Pudupet",
      assigneeName: null,
      language: "ta-IN",
      missing: [],
    });
    const [system, user] = sentMessages();
    expect(system.role).toBe("system");
    for (const name of [...ctx.memberNames, ...ctx.placeNames]) expect(system.content).toContain(`"${name}"`);
    expect(system.content).toMatch(/never invent/i);
    expect(user.content).toContain(EGG_TRAY);
    expect(user.content).toContain("ta-IN");
  });

  it("drops an assignee who is not a family member (→ anyone)", async () => {
    llmReturns({ task: "buy milk", taskOriginal: "பால் வாங்கு", placeQuery: "Pudupet", assigneeName: "Ravi", language: "ta-IN", missing: [] });
    const draft = await understandErrand("ரவி புதுப்பேட்டை போனா பால் வாங்கு", "ta-IN", ctx);
    expect(draft.assigneeName).toBeNull();
  });

  it("maps a family member's name to its exact spelling", async () => {
    llmReturns({ task: "buy milk", taskOriginal: "दूध लाना", placeQuery: "Pudupet", assigneeName: " appa ", language: "hi-IN", missing: [] });
    const draft = await understandErrand("पापा पुदुपेट जाएँ तो दूध लाना", "hi-IN", ctx);
    expect(draft.assigneeName).toBe("Appa");
  });

  it("keeps a missing place missing even when the model fills one in", async () => {
    llmReturns({
      task: "buy an egg tray",
      taskOriginal: "முட்டை ட்ரே வாங்கு",
      placeQuery: "Pudupet",
      assigneeName: null,
      language: "ta-IN",
      missing: ["place"],
    });
    const draft = await understandErrand("முட்டை ட்ரே வாங்கு", "ta-IN", ctx);
    expect(draft.placeQuery).toBe("");
    expect(draft.missing).toEqual(["place"]);
    expect(draft.task).toBe("buy an egg tray");
  });

  it("lists an empty task as missing even when the model forgot to", async () => {
    llmReturns({ task: "", taskOriginal: "", placeQuery: "Pudupet", assigneeName: null, language: "en-IN", missing: [] });
    const draft = await understandErrand("when someone goes to Pudupet", "en-IN", ctx);
    expect(draft.missing).toEqual(["task"]);
    expect(draft.task).toBe("");
    expect(draft.taskOriginal).toBe("");
  });

  it("does not keep half a task (English task without the speaker's words)", async () => {
    llmReturns({ task: "buy vegetables", taskOriginal: "", placeQuery: "", assigneeName: null, language: "ta-IN", missing: ["place"] });
    const draft = await understandErrand("ஏதாவது", "ta-IN", ctx);
    expect(draft).toMatchObject({ task: "", taskOriginal: "", placeQuery: "", missing: ["task", "place"] });
  });

  it("retries once when the model returns a language outside the 11, then fails with SarvamError", async () => {
    llmReturns(
      { task: "x", taskOriginal: "x", placeQuery: "y", assigneeName: null, language: "fr-FR", missing: [] },
      { task: "x", taskOriginal: "x", placeQuery: "y", assigneeName: null, language: "fr-FR", missing: [] },
    );
    await expect(understandErrand("x", null, ctx)).rejects.toThrow(/errand_draft/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws KeyNotSetError with no key", async () => {
    vi.stubEnv("SARVAM_API_KEY", "");
    await expect(understandErrand(EGG_TRAY, "ta-IN", ctx)).rejects.toBeInstanceOf(KeyNotSetError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

const draft = {
  task: "buy an egg tray",
  taskOriginal: "ஒரு முட்டை ட்ரே வாங்கிட்டு வர",
  placeQuery: "Pudupet",
  assigneeName: null,
  language: "ta-IN" as const,
  missing: [],
};

describe("classifyAnswer", () => {
  it("returns YES for ஆமாம் and sends the current draft", async () => {
    llmReturns({ intent: "YES" });
    await expect(classifyAnswer("ஆமாம்", draft, ctx.memberNames)).resolves.toEqual({ intent: "YES" });
    expect(sentMessages()[1].content).toContain('"placeQuery":"Pudupet"');
  });

  it("returns a CHANGE with radius and a matched member", async () => {
    llmReturns({ intent: "CHANGE", changes: { radiusM: 2000, assigneeName: "APPA" } });
    await expect(classifyAnswer("2 km, அப்பா மட்டும்", draft, ctx.memberNames)).resolves.toEqual({
      intent: "CHANGE",
      changes: { radiusM: 2000, assigneeName: "Appa" },
    });
  });

  it("turns a CHANGE to an unknown person into UNCLEAR", async () => {
    llmReturns({ intent: "CHANGE", changes: { assigneeName: "Ravi" } });
    await expect(classifyAnswer("ரவி மட்டும்", draft, ctx.memberNames)).resolves.toEqual({ intent: "UNCLEAR" });
  });
});

describe("classifyReply and writeReminderText", () => {
  it("classifies a spoken reply", async () => {
    llmReturns({ intent: "DONE" });
    await expect(classifyReply("வாங்கிட்டேன்", "buy an egg tray")).resolves.toEqual({ intent: "DONE" });
    expect(sentMessages()[1].content).toContain("buy an egg tray");
  });

  it("writes the reminder in the recipient's language", async () => {
    llmReturns({ text: "அப்பா, புதுப்பேட்டை வந்துட்டீங்க. ஒரு முட்டை ட்ரே வாங்கிட்டு வரீங்களா?" });
    const { text } = await writeReminderText("buy an egg tray", "Pudupet", "ta-IN", "Appa");
    expect(text).toContain("முட்டை");
    const [system, user] = sentMessages();
    expect(system.content).toContain("ta-IN (Tamil)");
    expect(user.content).toContain("Task: buy an egg tray");
    expect(user.content).toContain("Recipient: Appa");
  });
});
