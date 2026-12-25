import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { db } from "@/lib/db";
import { sendPasswordResetEmail, sendVerificationEmail } from "@/lib/email";
import { PLATFORM_ROLES } from "@/lib/permissions";
import { recordAuditLog } from "@/lib/audit";

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

/**
 * Better Auth server instance:
 * - Email sign-up/in with email verification and password reset
 * - Google OAuth (enabled when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set)
 * - TOTP + backup code MFA via twoFactor plugin (required for Super Admin, Owner, HR Admin)
 * - platformRole & activeOrganizationId locked with `input: false` so clients cannot spoof them
 *
 * When running the Better Auth CLI against this file (which imports `server-only`
 * via `src/lib/db.js`), pass Node's `react-server` condition:
 *   NODE_OPTIONS=--conditions=react-server npx @better-auth/cli generate
 */
export const auth = betterAuth({
  appName: "HireMind AI",
  database: prismaAdapter(db, {
    provider: "postgresql",
  }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    async sendResetPassword({ user, url }) {
      await sendPasswordResetEmail({ to: user.email, name: user.name, url });
      await recordAuditLog(db, {
        actorUserId: user.id,
        action: "auth.password_reset_requested",
        targetType: "user",
        targetId: user.id,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    async sendVerificationEmail({ user, url }) {
      await sendVerificationEmail({ to: user.email, name: user.name, url });
    },
  },
  ...(googleClientId && googleClientSecret
    ? {
        socialProviders: {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        },
      }
    : {}),
  user: {
    additionalFields: {
      platformRole: {
        type: "string",
        required: false,
        defaultValue: PLATFORM_ROLES.USER,
        input: false,
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh daily
    additionalFields: {
      activeOrganizationId: {
        type: "string",
        required: false,
        input: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({
          data: {
            ...user,
            platformRole: PLATFORM_ROLES.USER,
          },
        }),
      },
    },
  },
  plugins: [
    twoFactor({
      issuer: "HireMind AI",
    }),
    nextCookies(),
  ],
});

export const isGoogleOAuthEnabled = Boolean(googleClientId && googleClientSecret);
