import { z } from "zod";
import { languageCodeSchema, type LanguageCode } from "@/lib/languages";
import { prisma } from "../db";
import { NotFoundError } from "../errors";
import type { Actor } from "../types";

/**
 * auth — sessions, sign-up, login, demo login, families and invites.
 * Passwords: bcryptjs. Session: iron-session, signed HTTP-only cookie (see ./config.ts), holding only memberId.
 * Session helpers read/write cookies via `next/headers`, so call them from route handlers / server components.
 *
 * `/` never requires a session: with none, the home screen shows the demo family (AGENT.md hard rule).
 */

export { sessionOptions, sessionPassword, SESSION_COOKIE, type SessionData } from "./config";

export type CurrentMember = {
  id: string;
  familyId: string;
  name: string;
  email: string | null;
  language: LanguageCode;
  isDemo: boolean;
};

export const signUpSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8).max(200),
  language: languageCodeSchema,
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const logInSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});
export type LogInInput = z.infer<typeof logInSchema>;

export const demoLogInSchema = z.object({
  memberId: z.string().min(1),
});

export const newFamilySchema = z.object({
  name: z.string().trim().min(1).max(100),
  homeTown: z.string().trim().min(1).max(100),
  homeLat: z.number().min(-90).max(90),
  homeLng: z.number().min(-180).max(180),
});
export type NewFamilyInput = z.infer<typeof newFamilySchema>;

export const joinSchema = z.object({
  token: z.string().min(1),
});

export type FamilyView = {
  id: string;
  name: string;
  homeTown: string;
  homeLat: number;
  homeLng: number;
  members: { id: string; name: string; language: string; isDemo: boolean }[];
};

/** Creates a member (no family yet) and logs them in. Throws ConflictError("EMAIL_TAKEN"). */
export async function signUp(input: SignUpInput): Promise<CurrentMember> {
  void input;
  throw new Error("not implemented");
}

/** Checks email + password and starts a session. Throws UnauthorizedError on a mismatch. */
export async function logIn(input: LogInInput): Promise<CurrentMember> {
  void input;
  throw new Error("not implemented");
}

export async function logOut(): Promise<void> {
  throw new Error("not implemented");
}

/** Starts a session as a seeded demo member (isDemo = true only). Used by the "Who am I?" switcher. */
export async function demoLogIn(memberId: string): Promise<CurrentMember> {
  void memberId;
  throw new Error("not implemented");
}

/** Creates a family with the member as its first member. */
export async function createFamily(memberId: string, input: NewFamilyInput): Promise<FamilyView> {
  void memberId;
  void input;
  throw new Error("not implemented");
}

/** A family with its members (oldest first). Throws NotFoundError. */
export async function getFamily(familyId: string): Promise<FamilyView> {
  const family = await prisma.family.findUnique({
    where: { id: familyId },
    select: {
      id: true,
      name: true,
      homeTown: true,
      homeLat: true,
      homeLng: true,
      members: {
        select: { id: true, name: true, language: true, isDemo: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!family) throw new NotFoundError("Family");
  return family;
}

/** Absolute invite URL (`${origin}/join?token=…`) for sharing on WhatsApp. */
export async function inviteLink(familyId: string, origin: string): Promise<string> {
  void familyId;
  void origin;
  throw new Error("not implemented");
}

/** Moves the member into the family that owns `token`. Throws NotFoundError for an unknown token. */
export async function join(token: string, memberId: string): Promise<FamilyView> {
  void token;
  void memberId;
  throw new Error("not implemented");
}

/** The logged-in member, or null with no session. */
export async function currentMember(): Promise<CurrentMember | null> {
  throw new Error("not implemented");
}

/** The logged-in member as an Actor; throws UnauthorizedError (401) with no session. */
export async function requireMember(): Promise<CurrentMember & { actor: Actor }> {
  throw new Error("not implemented");
}
