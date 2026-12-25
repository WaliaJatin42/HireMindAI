import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { aiFeedbackSchema } from "@/features/screening/schemas/screening-schemas";

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.CANDIDATES_MANAGE, request.headers);
    const body = aiFeedbackSchema.parse(await request.json());

    const analysis = await db.candidateMatchAnalysis.findFirst({
      where: { id: body.analysisId, organizationId: actor.organizationId },
      select: { id: true },
    });
    if (!analysis) {
      throw new AppError("NOT_FOUND", "Match analysis not found.", 404);
    }

    const feedback = await db.aiFeedback.create({
      data: {
        organizationId: actor.organizationId,
        analysisId: analysis.id,
        authorId: actor.userId,
        rating: body.rating ?? null,
        comment: body.comment ?? null,
        correction: body.correction ?? null,
      },
    });

    return apiSuccess({ feedback }, 201, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
