import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { canManageRole, ORG_ROLES, PERMISSIONS } from "@/lib/permissions";
import { updateMemberRoleSchema } from "@/features/organizations/schemas/org-schemas";

export async function PATCH(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { memberId } = await context.params;
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.MEMBERS_MANAGE,
      request.headers,
    );
    const body = updateMemberRoleSchema.parse(await request.json());

    // Scoped lookup returns null for any ID belonging to another company (404).
    const target = await tenantDb.memberships.findById(memberId);
    if (!target) {
      throw new AppError("NOT_FOUND", "Member not found.", 404);
    }

    if (!canManageRole(actor.orgRole, target.role) || !canManageRole(actor.orgRole, body.role)) {
      throw new AppError("FORBIDDEN", "You cannot modify or assign this role.", 403);
    }

    if (target.role === ORG_ROLES.OWNER && body.role !== ORG_ROLES.OWNER) {
      const ownerCount = await tenantDb.memberships.countByRole(ORG_ROLES.OWNER);
      if (ownerCount <= 1) {
        throw new AppError(
          "LAST_OWNER",
          "An organization must keep at least one Owner.",
          409,
        );
      }
    }

    const updated = await tenantDb.memberships.updateRole(target.id, body.role);
    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "member.role_updated",
      targetType: "membership",
      targetId: target.id,
      metadata: {
        memberUserId: target.userId,
        previousRole: target.role,
        nextRole: body.role,
      },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ member: updated }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function DELETE(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { memberId } = await context.params;
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.MEMBERS_MANAGE,
      request.headers,
    );

    const target = await tenantDb.memberships.findById(memberId);
    if (!target) {
      throw new AppError("NOT_FOUND", "Member not found.", 404);
    }

    if (!canManageRole(actor.orgRole, target.role)) {
      throw new AppError("FORBIDDEN", "You cannot remove this member.", 403);
    }

    if (target.role === ORG_ROLES.OWNER) {
      const ownerCount = await tenantDb.memberships.countByRole(ORG_ROLES.OWNER);
      if (ownerCount <= 1) {
        throw new AppError(
          "LAST_OWNER",
          "Cannot remove the last Owner from the organization.",
          409,
        );
      }
    }

    await tenantDb.memberships.remove(target.id);
    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "member.removed",
      targetType: "membership",
      targetId: target.id,
      metadata: { memberUserId: target.userId, role: target.role },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ deleted: true, id: target.id }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
