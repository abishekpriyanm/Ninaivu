export const SARVAM_KEY_NOT_SET = "SARVAM_KEY_NOT_SET" as const;

/** Thrown by every sarvam function when SARVAM_API_KEY is empty. A normal, handled state (keyless mode). */
export class KeyNotSetError extends Error {
  readonly code = SARVAM_KEY_NOT_SET;
  constructor() {
    super("Sarvam key not set");
    this.name = "KeyNotSetError";
  }
}

/** Thrown when Sarvam answers with a non-2xx status or a reply that fails validation. */
/** Code returned with 502 when a Sarvam call fails. */
export const SARVAM_UNAVAILABLE = "SARVAM_UNAVAILABLE";

export class SarvamError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "SarvamError";
  }
}

export function isKeyNotSetError(err: unknown): err is KeyNotSetError {
  return err instanceof KeyNotSetError;
}

/** The one response shape for "no key": `503 { code: "SARVAM_KEY_NOT_SET" }`. */
export function keyNotSetResponse(): Response {
  return Response.json(
    { code: SARVAM_KEY_NOT_SET, message: "Sarvam key not set. Use the typed form." },
    { status: 503 },
  );
}

/**
 * Maps Sarvam errors to responses; returns null for any other error.
 * - KeyNotSetError → 503 { code: "SARVAM_KEY_NOT_SET" } (keyless mode: banner + typed form)
 * - SarvamError    → 502 { code: "SARVAM_UNAVAILABLE" } (Sarvam failed or timed out: offer the typed form)
 */
export function sarvamErrorResponse(err: unknown): Response | null {
  if (isKeyNotSetError(err)) return keyNotSetResponse();
  if (err instanceof SarvamError) {
    console.error(`sarvam: ${err.message}${err.status ? ` (status ${err.status})` : ""}`);
    return Response.json(
      { code: SARVAM_UNAVAILABLE, message: "Voice is unavailable right now. Use the typed form." },
      { status: 502 },
    );
  }
  return null;
}
