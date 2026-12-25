import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { db } from "@/lib/db";

/**
 * Better Auth server instance (default self-hosted auth).
 * Swap to Clerk later if you prefer a hosted authentication service.
 * When running the Better Auth CLI against this file (which imports `server-only`
 * via `src/lib/db.js`), pass Node's `react-server` condition:
 *   NODE_OPTIONS=--conditions=react-server npx @better-auth/cli generate
 */
export const auth = betterAuth({
  database: prismaAdapter(db, {
    provider: "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
  },
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL,
});
