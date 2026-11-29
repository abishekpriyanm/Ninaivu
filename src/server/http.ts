import { ZodError, type ZodType } from "zod";
import { AppError } from "./errors";
import { sarvamErrorResponse } from "./sarvam/errors";

/**
 * Helpers that keep API route handlers thin:
 *
 *   export async function POST(req: Request) {
 *     try {
 *       const input = await parseJson(req, newReminderSchema);
 *       return Response.json(await errands.create(input, actor), { status: 201 });
 *     } catch (err) {
 *       return routeError(err);
 *     }
 *   }
 */

/** Reads the JSON body and validates it with zod. Throws ZodError (→ 400) on bad input. */
export async function parseJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = undefined;
  }
  return schema.parse(body);
}

export function jsonError(status: number, code: string, message: string, extra?: Record<string, unknown>): Response {
  return Response.json({ code, message, ...extra }, { status });
}

/**
 * The single error → response mapping for every route:
 * - KeyNotSetError → 503 { code: "SARVAM_KEY_NOT_SET" }
 * - SarvamError    → 502 { code: "SARVAM_UNAVAILABLE" }
 * - ZodError       → 400 { code: "INVALID_INPUT", issues }
 * - AppError       → its status and code (+ details, e.g. 409 { acceptedBy })
 * - anything else  → 500 { code: "INTERNAL" } (logged)
 */
export function routeError(err: unknown): Response {
  const sarvam = sarvamErrorResponse(err);
  if (sarvam) return sarvam;
  if (err instanceof ZodError) {
    return jsonError(400, "INVALID_INPUT", "Invalid input", { issues: err.issues });
  }
  if (err instanceof AppError) {
    return jsonError(err.status, err.code, err.message, err.details);
  }
  console.error(err);
  return jsonError(500, "INTERNAL", "Something went wrong");
}
