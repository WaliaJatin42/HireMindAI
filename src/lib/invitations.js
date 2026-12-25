import crypto from "node:crypto";
import { AppError } from "./api-response.js";

export const INVITATION_TTL_HOURS = 72;

/**
 * Generates a cryptographically strong single-use invitation token and its SHA-256 hash.
 * Only the hash is stored in the database so a DB leak cannot be used to redeem invites.
 */
export function createInvitationToken() {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashInvitationToken(token);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);
  return { token, tokenHash, expiresAt };
}

export function hashInvitationToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

/**
 * Validates and atomically redeems a single-use invitation inside a Prisma transaction.
 * Guarantees an invitation can only ever be accepted once, before expiry, while unrevoked,
 * and by a user whose verified email matches the invited email.
 */
export async function acceptInvitationTransaction({
  prismaClient,
  token,
  user,
  sessionId,
  ipAddress = null,
  userAgent = null,
}) {
  if (!token || typeof token !== "string") {
    throw new AppError("INVALID_INVITATION", "Invitation link is invalid.", 400);
  }
  if (!user?.id || !user?.email) {
    throw new AppError("UNAUTHORIZED", "You must be signed in to accept an invitation.", 401);
  }
  if (!user.emailVerified) {
    throw new AppError(
      "EMAIL_NOT_VERIFIED",
      "Please verify your email address before accepting an invitation.",
      403,
    );
  }

  const tokenHash = hashInvitationToken(token);
  const now = new Date();

  return prismaClient.$transaction(async (tx) => {
    const invitation = await tx.invitation.findUnique({
      where: { tokenHash },
      include: {
        organization: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    if (!invitation) {
      throw new AppError("NOT_FOUND", "Invitation not found or invalid.", 404);
    }

    if (invitation.revokedAt) {
      throw new AppError("INVITATION_REVOKED", "This invitation has been revoked.", 410);
    }

    if (invitation.acceptedAt) {
      throw new AppError("INVITATION_USED", "This invitation has already been used.", 409);
    }

    if (invitation.expiresAt <= now) {
      throw new AppError("INVITATION_EXPIRED", "This invitation has expired.", 410);
    }

    if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new AppError(
        "INVITATION_EMAIL_MISMATCH",
        "This invitation was sent to a different email address.",
        403,
      );
    }

    // Atomic single-use claim: fails if another concurrent request claimed it first.
    const claimed = await tx.invitation.updateMany({
      where: {
        id: invitation.id,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        acceptedAt: now,
        acceptedById: user.id,
      },
    });

    if (claimed.count !== 1) {
      throw new AppError("INVITATION_USED", "This invitation is no longer available.", 409);
    }

    const existingMembership = await tx.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: invitation.organizationId,
          userId: user.id,
        },
      },
    });

    const membership =
      existingMembership ??
      (await tx.membership.create({
        data: {
          organizationId: invitation.organizationId,
          userId: user.id,
          role: invitation.role,
        },
      }));

    if (sessionId) {
      await tx.session.update({
        where: { id: sessionId },
        data: { activeOrganizationId: invitation.organizationId },
      });
    }

    await tx.auditLog.create({
      data: {
        organizationId: invitation.organizationId,
        actorUserId: user.id,
        action: "invitation.accepted",
        targetType: "invitation",
        targetId: invitation.id,
        metadata: {
          role: membership.role,
          alreadyMember: Boolean(existingMembership),
        },
        ipAddress,
        userAgent,
      },
    });

    return {
      organization: invitation.organization,
      membership,
    };
  });
}
