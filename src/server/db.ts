import { PrismaClient } from "@prisma/client";

/**
 * One PrismaClient per process. In dev, Next.js hot reload re-evaluates modules,
 * so the client is kept on globalThis to avoid exhausting connections.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export type { Prisma, ReminderStatus } from "@prisma/client";
