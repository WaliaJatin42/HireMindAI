import "server-only";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;

function isPrismaClientCurrent(client) {
  // Ensure hot-reloading after adding new Prisma models does not keep a stale dev singleton.
  return Boolean(
    client &&
      typeof client.interview?.count === "function" &&
      typeof client.subscription?.findUnique === "function" &&
      typeof client.aiConversation?.findMany === "function",
  );
}

export const db = isPrismaClientCurrent(globalForPrisma.prisma)
  ? globalForPrisma.prisma
  : new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
