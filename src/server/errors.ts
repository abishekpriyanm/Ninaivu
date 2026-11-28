/**
 * Errors that server modules throw and `routeError` (src/server/http.ts) turns into HTTP responses.
 * Modules throw these; route handlers never build error JSON by hand.
 */

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** 401 — no session where one is required. */
export class UnauthorizedError extends AppError {
  constructor(message = "Not logged in") {
    super(401, "UNAUTHORIZED", message);
  }
}

/** 403 — the record belongs to another family, or the action isn't allowed for this member. */
export class ForbiddenError extends AppError {
  constructor(message = "Not allowed") {
    super(403, "FORBIDDEN", message);
  }
}

/** 404 — no such record in this member's family. */
export class NotFoundError extends AppError {
  constructor(what: string) {
    super(404, "NOT_FOUND", `${what} not found`);
  }
}

/** 409 — a rule rejected the change (e.g. someone else already accepted, or an invalid status change). */
export class ConflictError extends AppError {
  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(409, code, message, details);
  }
}

/** 409 `ALREADY_ACCEPTED` — first accept wins; `acceptedBy` is the winner's name. */
export class AlreadyAcceptedError extends ConflictError {
  constructor(readonly acceptedBy: { id: string; name: string } | null) {
    super("ALREADY_ACCEPTED", `${acceptedBy?.name ?? "Someone"} is getting it`, { acceptedBy });
  }
}
