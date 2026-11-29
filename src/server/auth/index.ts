import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { getIronSession } from "iron-session";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { DEFAULT_LANGUAGE, isLanguageCode, languageCodeSchema, type LanguageCode } from "@/lib/languages";
import { prisma } from "../db";
import { DEFAULT_DEMO_MEMBER_ID, DEMO_FAMILY, DEMO_FAMILY_ID } from "../demo";
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from "../errors";
import type { Actor } from "../types";
import { cookieSecure, sessionOptions, type SessionData } from "./config";

/**
 * auth — sessions, sign-up, login, demo login, families and invites.
 * Passwords: bcryptjs (cost 10). Session: iron-session, signed HTTP-only cookie (see ./config.ts), holding only memberId.
 * Session helpers read/write cookies via `next/headers`, so call them from route handlers / server components.
 *
 * `/` never requires a session: with none, the home screen shows the demo family (AGENT.md hard rule).
 * Every member always belongs to exactly one family: sign-up creates a personal family, and
 * createFamily / join move the member (an emptied personal family is deleted).
 */

export { cookieSecure, sessionOptions, sessionPassword, SESSION_COOKIE, type SessionData } from "./config";

export const BCRYPT_COST = 10;
const LOGIN_FAILED = "Email or password is wrong";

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
  password: z.string().min(8, "Use at least 8 characters").max(200),
  language: languageCodeSchema,
});
export type SignUpInput = z.input<typeof signUpSchema>;

export const logInSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});
export type LogInInput = z.input<typeof logInSchema>;

export const demoLogInSchema = z.object({
  memberId: z.string().min(1),
});

export const newFamilySchema = z.object({
  name: z.string().trim().min(1).max(100),
  homeTown: z.string().trim().min(1).max(100),
  homeLat: z.number().min(-90).max(90),
  homeLng: z.number().min(-180).max(180),
});
export type NewFamilyInput = z.input<typeof newFamilySchema>;

export const joinSchema = z.object({
  token: z.string().trim().min(1).max(200),
});

export type FamilyView = {
  id: string;
  name: string;
  homeTown: string;
  homeLat: number;
  homeLng: number;
  members: { id: string; name: string; language: string; isDemo: boolean }[];
};

/** What the join screen shows before the visitor commits. */
export type InvitePreview = {
  familyId: string;
  name: string;
  homeTown: string;
  memberCount: number;
};

const memberSelect = {
  id: true,
  familyId: true,
  name: true,
  email: true,
  language: true,
  isDemo: true,
} as const;

type MemberRow = {
  id: string;
  familyId: string;
  name: string;
  email: string | null;
  language: string;
  isDemo: boolean;
};

function toCurrentMember(row: MemberRow): CurrentMember {
  return {
    id: row.id,
    familyId: row.familyId,
    name: row.name,
    email: row.email,
    language: isLanguageCode(row.language) ? row.language : DEFAULT_LANGUAGE,
    isDemo: row.isDemo,
  };
}

function newInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

// ---------------------------------------------------------------------------------------------------------------
// Session cookie

async function getSession() {
  const h = await headers();
  return getIronSession<SessionData>(await cookies(), sessionOptions(cookieSecure(h.get("x-forwarded-proto"))));
}

async function startSession(memberId: string): Promise<void> {
  const session = await getSession();
  session.memberId = memberId;
  await session.save();
}

// ---------------------------------------------------------------------------------------------------------------
// Accounts

/**
 * Creates a member with a bcrypt-hashed password in a fresh personal family ("<name>'s family", demo home town)
 * and logs them in. Throws ConflictError("EMAIL_TAKEN") when the (lower-cased) email is already used.
 */
export async function signUp(input: SignUpInput): Promise<CurrentMember> {
  const data = signUpSchema.parse(input);

  const existing = await prisma.member.findUnique({ where: { email: data.email }, select: { id: true } });
  if (existing) throw emailTaken();

  const passwordHash = await bcrypt.hash(data.password, BCRYPT_COST);

  let member: MemberRow;
  try {
    member = await prisma.$transaction(async (tx) => {
      const family = await tx.family.create({
        data: {
          name: `${data.name}'s family`,
          homeTown: DEMO_FAMILY.homeTown,
          homeLat: DEMO_FAMILY.homeLat,
          homeLng: DEMO_FAMILY.homeLng,
          inviteToken: newInviteToken(),
        },
        select: { id: true },
      });
      return tx.member.create({
        data: {
          familyId: family.id,
          name: data.name,
          email: data.email,
          passwordHash,
          language: data.language,
          isDemo: false,
        },
        select: memberSelect,
      });
    });
  } catch (err) {
    // Two sign-ups racing for the same email: the unique index decides.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw emailTaken();
    throw err;
  }

  await startSession(member.id);
  return toCurrentMember(member);
}

function emailTaken(): ConflictError {
  return new ConflictError("EMAIL_TAKEN", "An account with this email already exists");
}

let dummyHash: Promise<string> | null = null;
/** A real bcrypt hash to compare against when the email is unknown, so both failures take about as long. */
function timingDummyHash(): Promise<string> {
  dummyHash ??= bcrypt.hash("ninaivu-timing-dummy", BCRYPT_COST);
  return dummyHash;
}

/**
 * Checks email + password and starts a session. Any mismatch — unknown email, wrong password, or a demo member
 * (demo members have no password) — throws UnauthorizedError("Email or password is wrong").
 */
export async function logIn(input: LogInInput): Promise<CurrentMember> {
  const data = logInSchema.parse(input);
  const row = await prisma.member.findUnique({
    where: { email: data.email },
    select: { ...memberSelect, passwordHash: true },
  });

  const usable = row && !row.isDemo && row.passwordHash ? row : null;
  const ok = await bcrypt.compare(data.password, usable?.passwordHash ?? (await timingDummyHash()));
  if (!usable || !ok) throw new UnauthorizedError(LOGIN_FAILED);

  await startSession(usable.id);
  return toCurrentMember(usable);
}

export async function logOut(): Promise<void> {
  const session = await getSession();
  session.destroy();
}

/** Starts a session as a seeded demo member (isDemo = true only). Used by the "Who am I?" switcher. */
export async function demoLogIn(memberId: string): Promise<CurrentMember> {
  const member = await prisma.member.findUnique({
    where: { id: memberId },
    select: memberSelect,
  });
  if (!member) {
    throw new NotFoundError("Member");
  }
  if (!member.isDemo) {
    throw new ForbiddenError("Only demo members can use demo login");
  }

  await startSession(member.id);
  return toCurrentMember(member);
}

// ---------------------------------------------------------------------------------------------------------------
// Families and invites

type Tx = Prisma.TransactionClient;

async function requireRealMember(tx: Tx, memberId: string): Promise<MemberRow> {
  const member = await tx.member.findUnique({ where: { id: memberId }, select: memberSelect });
  if (!member) throw new NotFoundError("Member");
  if (member.isDemo) throw new ForbiddenError("Sign up to create or join a family");
  return member;
}

/**
 * Moves a member out of `fromFamilyId` into `toFamilyId`. In the family they leave, reminders assigned to them go
 * back to "anyone" and ones they had accepted reopen. A family left with no members is deleted.
 */
async function moveMember(tx: Tx, memberId: string, fromFamilyId: string, toFamilyId: string): Promise<void> {
  await tx.member.update({ where: { id: memberId }, data: { familyId: toFamilyId } });

  await tx.reminder.updateMany({
    where: { familyId: fromFamilyId, assigneeId: memberId },
    data: { assigneeId: null },
  });
  await tx.reminder.updateMany({
    where: { familyId: fromFamilyId, acceptedById: memberId, status: "ACCEPTED" },
    data: { acceptedById: null, status: "OPEN" },
  });

  if (fromFamilyId !== DEMO_FAMILY_ID) {
    const left = await tx.member.count({ where: { familyId: fromFamilyId } });
    if (left === 0) await tx.family.delete({ where: { id: fromFamilyId } });
  }
}

/** Creates a family and moves the member into it as its first member. Demo members can't (ForbiddenError). */
export async function createFamily(memberId: string, input: NewFamilyInput): Promise<FamilyView> {
  const data = newFamilySchema.parse(input);
  const familyId = await prisma.$transaction(async (tx) => {
    const member = await requireRealMember(tx, memberId);
    const family = await tx.family.create({
      data: { ...data, inviteToken: newInviteToken() },
      select: { id: true },
    });
    await moveMember(tx, member.id, member.familyId, family.id);
    return family.id;
  });
  return getFamily(familyId);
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

/** Absolute invite URL (`${origin}/join/${token}`) for sharing on WhatsApp. The demo family has none. */
export async function inviteLink(familyId: string, origin: string): Promise<string> {
  if (familyId === DEMO_FAMILY_ID) throw new ForbiddenError("The demo family can't invite people");
  const family = await prisma.family.findUnique({ where: { id: familyId }, select: { inviteToken: true } });
  if (!family) throw new NotFoundError("Family");
  return `${origin.replace(/\/+$/, "")}/join/${encodeURIComponent(family.inviteToken)}`;
}

/** The family an invite token belongs to, for the join screen. Throws NotFoundError("Invite"). */
export async function invitePreview(token: string): Promise<InvitePreview> {
  const family = await prisma.family.findUnique({
    where: { inviteToken: token },
    select: { id: true, name: true, homeTown: true, _count: { select: { members: true } } },
  });
  if (!family || family.id === DEMO_FAMILY_ID) throw new NotFoundError("Invite");
  return { familyId: family.id, name: family.name, homeTown: family.homeTown, memberCount: family._count.members };
}

/**
 * Moves the member into the family that owns `token`. Throws NotFoundError("Invite") for an unknown token and
 * ForbiddenError for demo members. Joining the family you're already in is a no-op.
 */
export async function join(token: string, memberId: string): Promise<FamilyView> {
  const familyId = await prisma.$transaction(async (tx) => {
    const target = await tx.family.findUnique({ where: { inviteToken: token }, select: { id: true } });
    if (!target || target.id === DEMO_FAMILY_ID) throw new NotFoundError("Invite");
    const member = await requireRealMember(tx, memberId);
    if (member.familyId !== target.id) {
      await moveMember(tx, member.id, member.familyId, target.id);
    }
    return target.id;
  });
  return getFamily(familyId);
}

/**
 * The public origin for links (invite URLs): the proxy's forwarded host/proto when present (Railway),
 * else the Host header, else the request URL.
 */
export function requestOrigin(req: Request): string {
  const url = new URL(req.url);
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = fwdHost || req.headers.get("host")?.trim() || url.host;
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = fwdProto || url.protocol.replace(/:$/, "");
  return `${proto}://${host}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Who is asking

/** The logged-in member, or DEFAULT_DEMO_MEMBER_ID in the demo family when there is no session. */
export async function currentMember(): Promise<CurrentMember | null> {
  const session = await getSession();

  if (session.memberId) {
    const member = await prisma.member.findUnique({
      where: { id: session.memberId },
      select: memberSelect,
    });
    if (member) {
      return toCurrentMember(member);
    }
  }

  const fallback = await prisma.member.findFirst({
    where: { id: DEFAULT_DEMO_MEMBER_ID, familyId: DEMO_FAMILY_ID, isDemo: true },
    select: memberSelect,
  });
  return fallback ? toCurrentMember(fallback) : null;
}

/** The logged-in member as an Actor; throws UnauthorizedError (401) if no member can be resolved. */
export async function requireMember(): Promise<CurrentMember & { actor: Actor }> {
  const member = await currentMember();
  if (!member) {
    throw new UnauthorizedError();
  }
  return {
    ...member,
    actor: { memberId: member.id, familyId: member.familyId },
  };
}

/** A real (signed-up, non-demo) logged-in member; throws UnauthorizedError otherwise. For family management. */
export async function requireAccount(): Promise<CurrentMember & { actor: Actor }> {
  const member = await requireMember();
  if (member.isDemo) throw new UnauthorizedError("Log in or sign up first");
  return member;
}
