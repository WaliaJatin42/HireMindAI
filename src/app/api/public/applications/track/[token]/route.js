import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { hashTrackingToken, STAGE_LABELS } from "@/lib/candidates";
import { db } from "@/lib/db";

/**
 * Candidate-facing application status tracker by secure hashed email link.
 * Exposes ONLY non-sensitive stage progress — never internal notes or other candidates.
 */
export async function GET(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { token } = await context.params;
    if (!token || typeof token !== "string") {
      throw new AppError("INVALID_TOKEN", "Invalid tracking link.", 400);
    }

    const tokenHash = hashTrackingToken(token);
    const application = await db.application.findUnique({
      where: { trackingTokenHash: tokenHash },
      select: {
        stage: true,
        appliedAt: true,
        updatedAt: true,
        organization: { select: { name: true, slug: true } },
        job: { select: { title: true, slug: true } },
        stageHistory: {
          orderBy: { changedAt: "asc" },
          select: {
            toStage: true,
            changedAt: true,
          },
        },
      },
    });

    if (!application) {
      throw new AppError("NOT_FOUND", "Application tracking link not found.", 404);
    }

    return apiSuccess(
      {
        organizationName: application.organization.name,
        jobTitle: application.job.title,
        stage: application.stage,
        stageLabel: STAGE_LABELS[application.stage] ?? application.stage,
        appliedAt: application.appliedAt,
        updatedAt: application.updatedAt,
        timeline: application.stageHistory.map((h) => ({
          stage: h.toStage,
          label: STAGE_LABELS[h.toStage] ?? h.toStage,
          changedAt: h.changedAt,
        })),
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
