/**
 * Idempotent seed: the demo family, its members and its place, with fixed ids.
 * Runs on every container start (after `prisma migrate deploy`). Safe to run any number of times:
 * it upserts fixed rows and never touches reminders or anything a visitor created.
 *
 *   npm run db:seed
 */
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { DEMO_FAMILY, DEMO_MEMBERS, DEMO_PLACES } from "../src/server/demo";

const prisma = new PrismaClient();

async function main() {
  const { id, ...family } = DEMO_FAMILY;
  await prisma.family.upsert({
    where: { id },
    create: { id, ...family, inviteToken: randomBytes(16).toString("base64url") },
    update: family,
  });

  for (const m of DEMO_MEMBERS) {
    const data = { name: m.name, language: m.language, isDemo: true, familyId: id };
    await prisma.member.upsert({ where: { id: m.id }, create: { id: m.id, ...data }, update: data });
  }

  for (const p of DEMO_PLACES) {
    const data = { name: p.name, lat: p.lat, lng: p.lng, radiusM: p.radiusM, familyId: id };
    await prisma.place.upsert({ where: { id: p.id }, create: { id: p.id, ...data }, update: data });
  }

  console.log(`seed: ${DEMO_FAMILY.name} — ${DEMO_MEMBERS.length} members, ${DEMO_PLACES.length} place(s)`);
}

main()
  .catch((err) => {
    console.error("seed failed", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
