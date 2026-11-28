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

/** Maps a KeyNotSetError to the 503 response; returns null for any other error. */
export function sarvamErrorResponse(err: unknown): Response | null {
  return isKeyNotSetError(err) ? keyNotSetResponse() : null;
}
