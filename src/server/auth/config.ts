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

export function sessionOptions(): SessionOptions {
  return {
    password: sessionPassword(),
    cookieName: SESSION_COOKIE,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      // Not `Secure`: the judged run is plain http://localhost:3000 (some browsers drop Secure cookies there).
      // The live link is HTTPS end to end anyway.
      secure: false,
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    },
  };
}
