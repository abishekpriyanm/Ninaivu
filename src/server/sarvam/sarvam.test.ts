import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { chatJson, extractJsonText, KeyNotSetError, SarvamError, speak, transcribe } from "./index";

const KEY = "test-key-123";
const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function chatReply(content: string | null): Response {
  return json({ id: "x", object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content } }] });
}

/** The nth fetch call as { url, headers, body }. */
function call(n = 0) {
  const [url, init] = fetchMock.mock.calls[n];
  return { url: String(url), headers: init?.headers as Record<string, string>, body: init?.body, init };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("SARVAM_API_KEY", KEY);
  vi.stubEnv("SARVAM_STT_MODEL", "");
  vi.stubEnv("SARVAM_LLM_MODEL", "");
  vi.stubEnv("SARVAM_TTS_MODEL", "");
  vi.stubEnv("SARVAM_TTS_SPEAKER", "");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const audio = { data: new Uint8Array([1, 2, 3, 4]), mime: "audio/webm;codecs=opus" };
const schema = z.object({ intent: z.enum(["YES", "NO"]) });

describe("sarvam without a key", () => {
  it.each([
    ["transcribe", () => transcribe(audio)],
    ["chatJson", () => chatJson([{ role: "user", content: "hi" }], schema, { name: "x" })],
    ["speak", () => speak("வணக்கம்", "ta-IN")],
  ])("%s throws KeyNotSetError and never calls the network", async (_name, run) => {
    vi.stubEnv("SARVAM_API_KEY", "   ");
    await expect(run()).rejects.toBeInstanceOf(KeyNotSetError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("transcribe", () => {
  it("posts multipart audio with model and language_code=unknown when there is no hint", async () => {
    fetchMock.mockResolvedValue(json({ request_id: "r", transcript: " வணக்கம் ", language_code: "ta-IN", language_probability: 0.93 }));

    const result = await transcribe(audio);

    const { url, headers, body, init } = call();
    expect(url).toBe("https://api.sarvam.ai/speech-to-text");
    expect(init?.method).toBe("POST");
    expect(headers["api-subscription-key"]).toBe(KEY);
    expect(headers["content-type"]).toBeUndefined(); // fetch sets the multipart boundary
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(body).toBeInstanceOf(FormData);
    const form = body as FormData;
    expect(form.get("model")).toBe("saaras:v4");
    expect(form.get("language_code")).toBe("unknown");
    const file = form.get("file") as File;
    // Browser MediaRecorder gives "audio/webm;codecs=opus"; Sarvam 400s on the parameter, so only the base type is sent.
    expect(file.type).toBe("audio/webm");
    expect(file.name).toBe("audio.webm");
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(audio.data);

    expect(result).toEqual({ transcript: "வணக்கம்", languageCode: "ta-IN", languageProbability: 0.93 });
  });

  it("passes a language hint and the model from env", async () => {
    vi.stubEnv("SARVAM_STT_MODEL", "saaras:v3");
    fetchMock.mockResolvedValue(json({ transcript: "haan", language_code: null }));

    const result = await transcribe(audio, "hi-IN");

    const form = call().body as FormData;
    expect(form.get("language_code")).toBe("hi-IN");
    expect(form.get("model")).toBe("saaras:v3");
    expect(result).toEqual({ transcript: "haan", languageCode: null, languageProbability: null });
  });

  it("maps a non-2xx reply to SarvamError with the status, without leaking the key", async () => {
    fetchMock.mockResolvedValue(json({ error: { message: `bad key ${KEY}` } }, 403));

    const err = await transcribe(audio).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SarvamError);
    expect((err as SarvamError).status).toBe(403);
    expect((err as SarvamError).message).toContain("403");
    expect((err as SarvamError).message).not.toContain(KEY);
  });

  it("maps a timeout to SarvamError", async () => {
    fetchMock.mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    await expect(transcribe(audio)).rejects.toThrow(/timed out/);
  });
});

describe("chatJson", () => {
  it("posts OpenAI-style messages with a json_schema response_format derived from zod", async () => {
    fetchMock.mockResolvedValue(chatReply('{"intent":"YES"}'));

    const result = await chatJson([{ role: "user", content: "ஆமாம்" }], schema, { name: "answer_intent", temperature: 0 });

    const { url, headers, body } = call();
    expect(url).toBe("https://api.sarvam.ai/v1/chat/completions");
    expect(headers["api-subscription-key"]).toBe(KEY);
    expect(headers["content-type"]).toBe("application/json");
    const sent = JSON.parse(String(body));
    expect(sent.model).toBe("sarvam-105b");
    expect(sent.temperature).toBe(0);
    expect(sent.messages).toEqual([{ role: "user", content: "ஆமாம்" }]);
    expect(sent.response_format.type).toBe("json_schema");
    expect(sent.response_format.json_schema.name).toBe("answer_intent");
    expect(sent.response_format.json_schema.schema).toMatchObject({
      type: "object",
      properties: { intent: { enum: ["YES", "NO"] } },
      required: ["intent"],
    });
    expect(result).toEqual({ intent: "YES" });
  });

  it("strips a <think> block and code fences before parsing", async () => {
    fetchMock.mockResolvedValue(chatReply('<think>The user said ஆமாம் which means {yes}.</think>\n```json\n{ "intent": "YES" }\n```'));
    await expect(chatJson([{ role: "user", content: "x" }], schema, { name: "x" })).resolves.toEqual({ intent: "YES" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries once on invalid JSON, feeding the problem back", async () => {
    fetchMock.mockResolvedValueOnce(chatReply("Sure! The answer is yes.")).mockResolvedValueOnce(chatReply('{"intent":"NO"}'));

    await expect(chatJson([{ role: "user", content: "x" }], schema, { name: "x" })).resolves.toEqual({ intent: "NO" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retry = JSON.parse(String(call(1).body));
    expect(retry.messages).toHaveLength(3);
    expect(retry.messages[2].content).toMatch(/not valid/);
  });

  it("retries once when the JSON fails the zod schema", async () => {
    fetchMock.mockResolvedValueOnce(chatReply('{"intent":"MAYBE"}')).mockResolvedValueOnce(chatReply('{"intent":"YES"}'));
    await expect(chatJson([{ role: "user", content: "x" }], schema, { name: "x" })).resolves.toEqual({ intent: "YES" });
  });

  it("throws SarvamError after two invalid replies", async () => {
    fetchMock.mockResolvedValueOnce(chatReply("not json")).mockResolvedValueOnce(chatReply(null));

    await expect(chatJson([{ role: "user", content: "x" }], schema, { name: "x" })).rejects.toBeInstanceOf(SarvamError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("extractJsonText", () => {
  it.each([
    ['{"a":1}', '{"a":1}'],
    ['<think>hmm {"a":0}</think>{"a":1}', '{"a":1}'],
    ['reasoning only</think>\n{"a":1}', '{"a":1}'],
    ['```json\n{"a":1}\n```', '{"a":1}'],
    ['Here you go: {"a":1} hope that helps', '{"a":1}'],
  ])("%j → %j", (input, out) => {
    expect(extractJsonText(input)).toBe(out);
  });
});

describe("speak", () => {
  it("posts text, language_code, model and speaker and returns audios[0] as base64 WAV", async () => {
    const wavBytes = Buffer.from("RIFF....WAVEfmt ");
    const b64 = wavBytes.toString("base64");
    fetchMock.mockResolvedValue(json({ request_id: "r", audios: [b64] }));

    const result = await speak("  புதுப்பேட்டை போனா முட்டை வாங்கிட்டு வாங்க  ", "ta-IN");

    const { url, headers, body } = call();
    expect(url).toBe("https://api.sarvam.ai/text-to-speech");
    expect(headers["api-subscription-key"]).toBe(KEY);
    expect(JSON.parse(String(body))).toEqual({
      text: "புதுப்பேட்டை போனா முட்டை வாங்கிட்டு வாங்க",
      language_code: "ta-IN",
      model: "bulbul:v3",
      speaker: "shubh",
      output_audio_codec: "wav",
    });
    expect(result).toEqual({ base64: b64, mime: "audio/wav" });
    expect(Buffer.from(result.base64, "base64").subarray(0, 4).toString()).toBe("RIFF");
  });

  it("uses the model and speaker from env", async () => {
    vi.stubEnv("SARVAM_TTS_MODEL", "bulbul:v4-flash");
    vi.stubEnv("SARVAM_TTS_SPEAKER", "Priya");
    fetchMock.mockResolvedValue(json({ audios: ["UklGRg=="] }));
    await speak("hello", "en-IN");
    const sent = JSON.parse(String(call().body));
    expect(sent.model).toBe("bulbul:v4-flash");
    expect(sent.speaker).toBe("priya");
  });

  it("rejects text over 2,500 characters without calling Sarvam", async () => {
    await expect(speak("அ".repeat(2501), "ta-IN")).rejects.toBeInstanceOf(SarvamError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats a reply with no audio as SarvamError", async () => {
    fetchMock.mockResolvedValue(json({ audios: [] }));
    await expect(speak("hello", "en-IN")).rejects.toBeInstanceOf(SarvamError);
  });
});
