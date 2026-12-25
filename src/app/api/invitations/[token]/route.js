import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { db } from "@/lib/db";
import { hashInvitationToken } from "@/lib/invitations";

export async function GET(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { token } = await context.params;
    if (!token || typeof token !== "string") {
      throw new AppError("INVALID_INVITATION", "Invitation link is invalid.", 400);
    }

    const tokenHash = hashInvitationToken(token);
    const invitation = await db.invitation.findUnique({
      where: { tokenHash },
      select: {
        email: true,
        role: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        organization: {
          select: { name: true, slug: true },
        },
      },
    });

    if (!invitation) {
      throw new AppError("NOT_FOUND", "Invitation not found.", 404);
    }

    const status = invitation.revokedAt
      ? "revoked"
      : invitation.acceptedAt
        ? "accepted"
        : invitation.expiresAt <= new Date()
          ? "expired"
          : "pending";

    return apiSuccess(
      {
        organizationName: invitation.organization.name,
        organizationSlug: invitation.organization.slug,
        email: invitation.email,
        role: invitation.role,
        expiresAt: invitation.expiresAt,
        status,
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
