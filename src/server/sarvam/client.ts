import { z, type ZodType } from "zod";
import { SARVAM_BASE_URL, type SarvamConfig } from "./config";
import { SarvamError } from "./errors";

/**
 * Low-level HTTP for Sarvam. Every call carries `api-subscription-key`, a timeout, and maps
 * failures to SarvamError(status, short message). The key is never logged or put in an error.
 */

export const SARVAM_TIMEOUT_MS = 20_000;

/** Longest error text copied from a Sarvam reply into a SarvamError message. */
const MAX_ERROR_DETAIL = 200;

export async function sarvamFetch(cfg: SarvamConfig, path: string, body: BodyInit, json: boolean): Promise<unknown> {
  const headers: Record<string, string> = { "api-subscription-key": cfg.apiKey };
  if (json) headers["content-type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${SARVAM_BASE_URL}${path}`, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(SARVAM_TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new SarvamError(timedOut ? `Sarvam ${path} timed out` : `Sarvam ${path} unreachable`);
  }

  if (!res.ok) {
    throw new SarvamError(`Sarvam ${path} failed (${res.status})${await errorDetail(res, cfg.apiKey)}`, res.status);
  }
  try {
    return await res.json();
  } catch {
    throw new SarvamError(`Sarvam ${path} returned non-JSON`, res.status);
  }
}

async function errorDetail(res: Response, apiKey: string): Promise<string> {
  let text = "";
  try {
    const raw = await res.text();
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: unknown } | string; message?: unknown; detail?: unknown };
      const msg =
        typeof parsed.error === "object" && parsed.error ? parsed.error.message : (parsed.error ?? parsed.message ?? parsed.detail);
      text = typeof msg === "string" ? msg : raw;
    } catch {
      text = raw;
    }
  } catch {
    return "";
  }
  text = text.split(apiKey).join("[key]").replace(/\s+/g, " ").trim().slice(0, MAX_ERROR_DETAIL);
  return text ? `: ${text}` : "";
}

/** Parses a Sarvam reply with zod; a wrong shape is a SarvamError, not a crash. */
export function parseReply<T>(path: string, schema: ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) throw new SarvamError(`Sarvam ${path} returned an unexpected shape`);
  return r.data;
}

// ── Reply shapes (docs.sarvam.ai, checked 29 Nov 2026) ─────────────────────

export const sttReplySchema = z.object({
  transcript: z.string(),
  language_code: z.string().nullish(),
  language_probability: z.number().nullish(),
});

export const chatReplySchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullish() }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
});

export const ttsReplySchema = z.object({
  audios: z.array(z.string().min(1)).min(1),
});

// ── chatJson helpers ────────────────────────────────────────────────────────

/**
 * Pulls the JSON object out of an LLM reply: drops `<think>…</think>` blocks (and an unclosed
 * leading one), code fences, and any prose around the outermost `{…}`.
 */
export function extractJsonText(content: string): string {
  let text = content.replace(/<think>[\s\S]*?<\/think>/gi, "");
  // A closing tag with no opening one: everything before it is reasoning.
  const close = text.toLowerCase().lastIndexOf("</think>");
  if (close !== -1) text = text.slice(close + "</think>".length);
  // An opening tag that never closed (reasoning cut off): drop it and keep whatever follows.
  text = text.replace(/<think>/gi, "");
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1];
  text = text.trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) text = text.slice(start, end + 1);
  return text;
}

/** JSON Schema for `response_format.json_schema.schema`, derived from the zod schema. */
export function jsonSchemaFor(schema: ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema, { unrepresentable: "any" }) as Record<string, unknown>;
  delete js.$schema;
  return js;
}
