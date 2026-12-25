import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { PERMISSIONS } from "@/lib/permissions";

export async function DELETE(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { invitationId } = await context.params;
    const { tenantDb } = await requirePermission(PERMISSIONS.INVITATIONS_MANAGE, request.headers);
    const revoked = await tenantDb.invitations.revoke(invitationId);

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "invitation.revoked",
      targetType: "invitation",
      targetId: revoked.id,
      metadata: { email: revoked.email, role: revoked.role },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ invitation: revoked }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
