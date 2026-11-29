import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * next/headers is replaced by an in-memory cookie jar, so the real signUp / logIn / currentMember run with
 * iron-session as they do in a route handler. `jar.clear()` = a fresh browser.
 */
const jar = vi.hoisted(() => {
  const store = new Map<string, string>();
  const headerMap = new Map<string, string>();
  return {
    store,
    headerMap,
    clear: () => store.clear(),
    cookieStore: {
      get: (name: string) => (store.has(name) ? { name, value: store.get(name)! } : undefined),
      getAll: () => [...store].map(([name, value]) => ({ name, value })),
      has: (name: string) => store.has(name),
      set: (name: string | { name: string; value: string }, value?: string, opts?: { maxAge?: number }) => {
        const n = typeof name === "string" ? name : name.name;
        const v = typeof name === "string" ? (value ?? "") : name.value;
        if (opts?.maxAge === 0 || v === "") store.delete(n);
        else store.set(n, v);
      },
      delete: (name: string) => store.delete(name),
    },
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => jar.cookieStore,
  headers: async () => new Headers([...jar.headerMap]),
}));

import bcrypt from "bcryptjs";
import { prisma } from "../db";
import { DEFAULT_DEMO_MEMBER_ID, DEMO_FAMILY_ID } from "../demo";
import * as errands from "../errands";
import { ConflictError, NotFoundError, UnauthorizedError } from "../errors";
import { cookieSecure } from "./config";
import {
  createFamily,
  currentMember,
  getFamily,
  invitePreview,
  inviteLink,
  join,
  logIn,
  logOut,
  requestOrigin,
  signUp,
} from "./index";

describe("cookie Secure flag (unit)", () => {
  const original = process.env.COOKIE_SECURE;
  afterAll(() => {
    if (original === undefined) delete process.env.COOKIE_SECURE;
    else process.env.COOKIE_SECURE = original;
  });

  it("is Secure only for https requests unless COOKIE_SECURE overrides", () => {
    delete process.env.COOKIE_SECURE;
    expect(cookieSecure(null)).toBe(false); // docker compose: plain http://localhost
    expect(cookieSecure("http")).toBe(false);
    expect(cookieSecure("https")).toBe(true); // Railway proxy
    expect(cookieSecure("https, http")).toBe(true);
    process.env.COOKIE_SECURE = "false";
    expect(cookieSecure("https")).toBe(false);
    process.env.COOKIE_SECURE = "true";
    expect(cookieSecure(null)).toBe(true);
  });

  it("builds invite origins from proxy headers", () => {
    const req = new Request("http://0.0.0.0:3000/api/family/invite", {
      headers: { "x-forwarded-host": "ninaivu.up.railway.app", "x-forwarded-proto": "https" },
    });
    expect(requestOrigin(req)).toBe("https://ninaivu.up.railway.app");
    expect(requestOrigin(new Request("http://localhost:3000/x", { headers: { host: "localhost:3000" } }))).toBe(
      "http://localhost:3000",
    );
  });
});

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
if (!hasDb) {
  console.warn("[auth.test.ts] Skipping Postgres tests: DATABASE_URL is unset");
}

describe.skipIf(!hasDb)("auth (Postgres)", () => {
  const runId = randomUUID().slice(0, 8);
  const email = (who: string) => `${who}-${runId}@example.test`;
  const createdEmails: string[] = [];
  const createdFamilies: string[] = [];

  async function newAccount(who: string, password = "correct horse") {
    jar.clear();
    const addr = email(who);
    createdEmails.push(addr);
    const member = await signUp({ name: who, email: addr, password, language: "ta-IN" });
    createdFamilies.push(member.familyId);
    return member;
  }

  beforeAll(async () => {
    // The demo family must exist for the no-session fallback and the demo-login check.
    await prisma.family.upsert({
      where: { id: DEMO_FAMILY_ID },
      create: {
        id: DEMO_FAMILY_ID,
        name: "Demo family",
        homeTown: "Chennai",
        homeLat: 13.0827,
        homeLng: 80.2707,
        inviteToken: `demo-${runId}`,
      },
      update: {},
    });
    await prisma.member.upsert({
      where: { id: DEFAULT_DEMO_MEMBER_ID },
      create: { id: DEFAULT_DEMO_MEMBER_ID, familyId: DEMO_FAMILY_ID, name: "Amma", language: "ta-IN", isDemo: true },
      update: {},
    });
  });

  beforeEach(() => jar.clear());

  afterAll(async () => {
    const members = await prisma.member.findMany({ where: { email: { in: createdEmails } }, select: { familyId: true } });
    const families = [...new Set([...createdFamilies, ...members.map((m) => m.familyId)])].filter(
      (id) => id !== DEMO_FAMILY_ID,
    );
    await prisma.member.deleteMany({ where: { email: { in: createdEmails } } });
    await prisma.family.deleteMany({ where: { id: { in: families } } });
    await prisma.$disconnect();
  });

  it("signs up into a personal family, stores only a bcrypt hash, and logs in", async () => {
    const asha = await newAccount("Asha");
    expect(asha.isDemo).toBe(false);
    expect(asha.language).toBe("ta-IN");
    expect((await currentMember())?.id).toBe(asha.id);

    const family = await getFamily(asha.familyId);
    expect(family.name).toBe("Asha's family");
    expect(family.members.map((m) => m.id)).toEqual([asha.id]);

    const row = await prisma.member.findUniqueOrThrow({ where: { id: asha.id }, select: { passwordHash: true } });
    expect(row.passwordHash).not.toBe("correct horse");
    expect(row.passwordHash).toMatch(/^\$2[aby]\$10\$/);
    expect(await bcrypt.compare("correct horse", row.passwordHash!)).toBe(true);

    await logOut();
    expect((await currentMember())?.id).toBe(DEFAULT_DEMO_MEMBER_ID); // back to the demo fallback

    const back = await logIn({ email: email("Asha").toUpperCase(), password: "correct horse" });
    expect(back.id).toBe(asha.id);
    expect((await currentMember())?.id).toBe(asha.id);
  });

  it("rejects a wrong password and an unknown email with the same 401", async () => {
    await newAccount("Bala");
    jar.clear();
    const wrong = logIn({ email: email("Bala"), password: "not the password" });
    await expect(wrong).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(wrong).rejects.toMatchObject({ status: 401, message: "Email or password is wrong" });
    await expect(logIn({ email: email("nobody"), password: "whatever1" })).rejects.toMatchObject({
      status: 401,
      message: "Email or password is wrong",
    });
    expect((await currentMember())?.isDemo).toBe(true);
  });

  it("rejects a duplicate email (any case) with 409 EMAIL_TAKEN", async () => {
    await newAccount("Chitra");
    const dup = signUp({ name: "Other", email: email("Chitra").toUpperCase(), password: "password123", language: "en-IN" });
    await expect(dup).rejects.toBeInstanceOf(ConflictError);
    await expect(dup).rejects.toMatchObject({ status: 409, code: "EMAIL_TAKEN" });
  });

  it("won't let a demo member log in by password", async () => {
    const demo = await prisma.member.findUniqueOrThrow({ where: { id: DEFAULT_DEMO_MEMBER_ID } });
    // Even if a demo row somehow had an email + hash, password login must refuse it.
    const demoEmail = email("demo-amma");
    const original = { email: demo.email, passwordHash: demo.passwordHash };
    await prisma.member.update({
      where: { id: DEFAULT_DEMO_MEMBER_ID },
      data: { email: demoEmail, passwordHash: await bcrypt.hash("password123", 4) },
    });
    try {
      await expect(logIn({ email: demoEmail, password: "password123" })).rejects.toMatchObject({ status: 401 });
    } finally {
      await prisma.member.update({ where: { id: DEFAULT_DEMO_MEMBER_ID }, data: original });
    }
  });

  it("create family + invite + join puts two members in one family that share reminders", async () => {
    const devi = await newAccount("Devi");
    const personalFamily = devi.familyId;
    const fam = await createFamily(devi.id, { name: "Kumar family", homeTown: "Madurai", homeLat: 9.9252, homeLng: 78.1198 });
    createdFamilies.push(fam.id);
    expect(fam.members.map((m) => m.id)).toEqual([devi.id]);
    // The emptied personal family is gone.
    expect(await prisma.family.findUnique({ where: { id: personalFamily } })).toBeNull();

    const url = await inviteLink(fam.id, "http://localhost:3000/");
    const token = decodeURIComponent(url.split("/join/")[1]);
    expect(url).toBe(`http://localhost:3000/join/${encodeURIComponent(token)}`);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect((await invitePreview(token)).name).toBe("Kumar family");

    const ezhil = await newAccount("Ezhil");
    const joined = await join(token, ezhil.id);
    expect(joined.id).toBe(fam.id);
    expect(joined.members.map((m) => m.id).sort()).toEqual([devi.id, ezhil.id].sort());

    const place = await prisma.place.create({ data: { familyId: fam.id, name: "Anna Nagar", lat: 9.93, lng: 78.14 } });
    const devisReminder = await errands.create(
      { task: "buy an egg tray", placeId: place.id, assigneeId: null },
      { memberId: devi.id, familyId: fam.id },
    );
    const ezhilNow = await prisma.member.findUniqueOrThrow({ where: { id: ezhil.id } });
    const ezhilsView = await errands.list(ezhilNow.familyId);
    const devisView = await errands.list((await prisma.member.findUniqueOrThrow({ where: { id: devi.id } })).familyId);
    expect(ezhilsView.map((r) => r.id)).toEqual(devisView.map((r) => r.id));
    expect(ezhilsView.map((r) => r.id)).toContain(devisReminder.id);
  });

  it("returns 404 for an unknown invite token", async () => {
    const farah = await newAccount("Farah");
    await expect(join("no-such-token", farah.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(join("no-such-token", farah.id)).rejects.toMatchObject({ status: 404 });
    await expect(invitePreview("no-such-token")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("keeps family A's reminders away from a member of family B", async () => {
    const gita = await newAccount("Gita");
    const hari = await newAccount("Hari");
    const placeA = await prisma.place.create({ data: { familyId: gita.familyId, name: "Pudupet", lat: 13.07, lng: 80.27 } });
    const secret = await errands.create(
      { task: "pick up the gift", placeId: placeA.id, assigneeId: null },
      { memberId: gita.id, familyId: gita.familyId },
    );
    const hariActor = { memberId: hari.id, familyId: hari.familyId };
    expect((await errands.list(hari.familyId)).map((r) => r.id)).not.toContain(secret.id);
    await expect(errands.get(secret.id, hariActor)).rejects.toBeInstanceOf(NotFoundError);
    await expect(errands.accept(secret.id, hariActor)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("won't let a demo member create or join a family", async () => {
    const isha = await newAccount("Isha");
    const token = decodeURIComponent((await inviteLink(isha.familyId, "http://x")).split("/join/")[1]);
    await expect(join(token, DEFAULT_DEMO_MEMBER_ID)).rejects.toMatchObject({ status: 403 });
    await expect(
      createFamily(DEFAULT_DEMO_MEMBER_ID, { name: "X", homeTown: "Y", homeLat: 0, homeLng: 0 }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(inviteLink(DEMO_FAMILY_ID, "http://x")).rejects.toMatchObject({ status: 403 });
  });
});
