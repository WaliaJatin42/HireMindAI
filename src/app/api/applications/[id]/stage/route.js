import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { updateApplicationStageSchema } from "@/features/candidates/schemas/candidate-schemas";

export async function PATCH(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_MANAGE,
      request.headers,
    );
    const body = updateApplicationStageSchema.parse(await request.json());

    const existing = await tenantDb.applications.findById(id);
    if (!existing) {
      throw new AppError("NOT_FOUND", "Application not found.", 404);
    }

    if (existing.stage === body.stage) {
      return apiSuccess({ application: existing }, 200, requestId);
    }

    const updated = await db.$transaction(async (tx) => {
      const app = await tx.application.update({
        where: { id: existing.id },
        data: { stage: body.stage },
      });

      await tx.applicationStageHistory.create({
        data: {
          organizationId: actor.organizationId,
          applicationId: existing.id,
          fromStage: existing.stage,
          toStage: body.stage,
          reason: body.reason || null,
          changedById: actor.userId,
        },
      });

      return tx.application.findFirst({
        where: { id: app.id, organizationId: actor.organizationId },
        include: {
          candidate: { select: { id: true, fullName: true, email: true } },
          job: { select: { id: true, title: true } },
          stageHistory: {
            orderBy: { changedAt: "desc" },
            include: { changedBy: { select: { id: true, name: true, email: true } } },
          },
        },
      });
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "application.stage_changed",
      targetType: "candidate",
      targetId: existing.candidateId,
      metadata: {
        applicationId: existing.id,
        fromStage: existing.stage,
        toStage: body.stage,
        reason: body.reason || null,
      },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ application: updated }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
