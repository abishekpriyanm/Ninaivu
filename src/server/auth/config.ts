import { createHash } from "node:crypto";
import type { SessionOptions } from "iron-session";

/** What the signed, HTTP-only session cookie holds. Nothing else. */
export type SessionData = {
  memberId?: string;
};

export const SESSION_COOKIE = "ninaivu_session";

/**
 * iron-session needs a password of at least 32 characters. SESSION_SECRET may be shorter
 * (the compose default is "dev-only-change-me"), so it is stretched with SHA-256 → 64 hex chars.
 */
export function sessionPassword(): string {
  const secret = process.env.SESSION_SECRET?.trim() || "dev-only-change-me";
  return createHash("sha256").update(`ninaivu:${secret}`).digest("hex");
}

/**
 * Whether the session cookie gets the `Secure` flag.
 *
 * - `COOKIE_SECURE=true` / `false` forces it.
 * - Otherwise: Secure only when the request itself arrived over HTTPS (`x-forwarded-proto: https`, as Railway's
 *   proxy sends). The judged `docker compose` run is plain http://localhost:3000, where browsers drop a Secure
 *   cookie, so a production build on http must still set a plain cookie or login would silently fail there.
 */
export function cookieSecure(forwardedProto: string | null | undefined): boolean {
  const override = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (override === "true") return true;
  if (override === "false") return false;
  const proto = forwardedProto?.split(",")[0]?.trim().toLowerCase();
  return proto === "https";
}

export function sessionOptions(secure = false): SessionOptions {
  return {
    password: sessionPassword(),
    cookieName: SESSION_COOKIE,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    },
  };
}
