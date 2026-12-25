import crypto from "node:crypto";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";

// Load .env if present (never prints secret values).
if (fs.existsSync(".env")) {
  for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const name = process.env.SUPER_ADMIN_NAME?.trim() || "Super Admin";

  if (!email || !password) {
    console.log(
      "Skipping Super Admin seed: set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD in .env (or shell env) and re-run `npm run db:seed`.",
    );
    return;
  }

  if (password.length < 12) {
    throw new Error("SUPER_ADMIN_PASSWORD must be at least 12 characters long.");
  }

  const passwordHash = await hashPassword(password);

  const existingUser = await prisma.user.findUnique({ where: { email } });
  const user = existingUser
    ? await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          name,
          platformRole: "SUPER_ADMIN",
          emailVerified: true,
        },
      })
    : await prisma.user.create({
        data: {
          id: crypto.randomUUID(),
          name,
          email,
          platformRole: "SUPER_ADMIN",
          emailVerified: true,
        },
      });

  const existingAccount = await prisma.account.findFirst({
    where: { userId: user.id, providerId: "credential" },
  });

  if (existingAccount) {
    await prisma.account.update({
      where: { id: existingAccount.id },
      data: { password: passwordHash },
    });
  } else {
    await prisma.account.create({
      data: {
        id: crypto.randomUUID(),
        accountId: user.id,
        providerId: "credential",
        userId: user.id,
        password: passwordHash,
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      actorUserId: user.id,
      action: "platform.super_admin_seeded",
      targetType: "user",
      targetId: user.id,
      metadata: { email: user.email },
    },
  });

  console.log(`Super Admin ready: ${user.email} (id: ${user.id}). Sign in and enable MFA at /settings/security.`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
