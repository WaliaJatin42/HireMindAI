import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { switchOrganizationSchema } from "@/features/organizations/schemas/org-schemas";

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const actor = await getAuthContext(request.headers, {
      allowMissingOrg: true,
      allowMfaPending: true,
    });
    const body = switchOrganizationSchema.parse(await request.json());

    // Only allow switching to an organization where the user has a verified membership.
    // Return 404 (not 403) so callers cannot probe whether another company's ID exists.
    const membership = actor.memberships.find((m) => m.organizationId === body.organizationId);
    if (!membership) {
      throw new AppError("NOT_FOUND", "Organization not found.", 404);
    }

    await db.session.update({
      where: { id: actor.sessionId },
      data: { activeOrganizationId: membership.organizationId },
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await db.auditLog.create({
      data: {
        organizationId: membership.organizationId,
        actorUserId: actor.userId,
        action: "session.organization_switched",
        targetType: "organization",
        targetId: membership.organizationId,
        metadata: { role: membership.role },
        ipAddress,
        userAgent,
      },
    });

    return apiSuccess(
      {
        activeOrganizationId: membership.organizationId,
        organization: membership.organization,
        role: membership.role,
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
