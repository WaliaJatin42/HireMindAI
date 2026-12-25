import { z } from "zod";
import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

const dashboardFeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional().default(""),
  editedSummary: z.string().trim().max(2000).optional(),
});

/**
 * Persists human feedback or edits on dashboard AI insights into `ai_feedback`
 * (keeping `analysisId: null` so it never collides with Module E resume analyses).
 */
export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(PERMISSIONS.ORG_READ, request.headers);
    const body = dashboardFeedbackSchema.parse(await request.json());

    const feedback = await db.aiFeedback.create({
      data: {
        organizationId: actor.organizationId,
        analysisId: null,
        authorId: actor.userId,
        rating: body.rating,
        comment: body.comment || null,
        correction: {
          source: "dashboard_insights",
          ...(body.editedSummary ? { editedSummary: body.editedSummary } : {}),
        },
      },
      select: {
        id: true,
        rating: true,
        comment: true,
        correction: true,
        createdAt: true,
      },
    });

    await tenantDb.auditLogs.record({
      action: "dashboard_insights.feedback",
      targetType: "ai_feedback",
      targetId: feedback.id,
      metadata: {
        rating: body.rating,
        hasEdit: Boolean(body.editedSummary),
      },
    });

    return apiSuccess({ feedback }, 201, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
