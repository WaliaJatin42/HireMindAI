import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { updateOrganizationSchema } from "@/features/organizations/schemas/org-schemas";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(PERMISSIONS.ORG_READ, request.headers, {
      allowMfaPending: true,
    });
    const organization = await tenantDb.organization.get();
    if (!organization) {
      throw new AppError("NOT_FOUND", "Organization not found.", 404);
    }

    return apiSuccess(
      {
        organization,
        role: actor.orgRole,
        mfaRequired: actor.mfaRequired,
        twoFactorEnabled: actor.twoFactorEnabled,
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function PATCH(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(PERMISSIONS.ORG_UPDATE, request.headers);
    const body = updateOrganizationSchema.parse(await request.json());

    if (body.slug && body.slug !== actor.organization?.slug) {
      const taken = await db.organization.findUnique({
        where: { slug: body.slug },
        select: { id: true },
      });
      if (taken && taken.id !== actor.organizationId) {
        throw new AppError("SLUG_TAKEN", "That organization URL slug is already in use.", 409);
      }
    }

    const updated = await tenantDb.organization.update({
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.slug !== undefined ? { slug: body.slug } : {}),
      ...(body.domain !== undefined ? { domain: body.domain || null } : {}),
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "organization.updated",
      targetType: "organization",
      targetId: updated.id,
      metadata: { fields: Object.keys(body) },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ organization: updated }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
