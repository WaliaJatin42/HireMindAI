import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { runStructuredAiPrompt } from "@/lib/ai/service";
import { logger } from "@/lib/logger";
import { PERMISSIONS } from "@/lib/permissions";
import {
  aiInterviewSummaryOutputSchema,
  submitInterviewFeedbackSchema,
} from "@/features/interviews/schemas/interview-schemas";

export async function POST(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.FEEDBACK_WRITE_OWN,
      request.headers,
    );
    const body = submitInterviewFeedbackSchema.parse(await request.json());

    const interview = await db.interview.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: {
        job: {
          include: {
            requirements: { include: { skill: { select: { name: true } } } },
          },
        },
      },
    });
    if (!interview) {
      throw new AppError("NOT_FOUND", "Interview not found.", 404);
    }

    if (body.scorecardId) {
      const scorecard = await db.interviewScorecard.findFirst({
        where: { id: body.scorecardId, organizationId: actor.organizationId },
      });
      if (!scorecard) {
        throw new AppError("NOT_FOUND", "Scorecard not found.", 404);
      }
    }

    let aiSummary = null;
    if (body.generateAiSummary) {
      try {
        const ratingsText =
          body.ratings.length > 0
            ? body.ratings.map((r) => `${r.label}: ${r.score}/${r.maxScore}`).join(", ")
            : "No numeric ratings provided.";
        const requirementsList = interview.job.requirements
          .map((r) => `${r.skill.name} (${r.type})`)
          .join(", ");

        const summaryResult = await runStructuredAiPrompt({
          prismaClient: db,
          organizationId: actor.organizationId,
          userId: actor.userId,
          promptKey: "interview-summary",
          variables: {
            jobTitle: interview.job.title,
            requirementsList: requirementsList || interview.job.title,
            ratingsText,
            notes: body.notes,
          },
          outputSchema: aiInterviewSummaryOutputSchema,
          temperature: 0.2,
        });
        aiSummary = [
          summaryResult.data.summary,
          summaryResult.data.strengths.length
            ? `Strengths: ${summaryResult.data.strengths.join("; ")}`
            : null,
          summaryResult.data.concerns.length
            ? `Open questions: ${summaryResult.data.concerns.join("; ")}`
            : null,
          summaryResult.data.requirementAlignment
            ? `Alignment: ${summaryResult.data.requirementAlignment}`
            : null,
        ]
          .filter(Boolean)
          .join("\n");
      } catch (err) {
        // Keep feedback submission reliable even if AI summary is unavailable.
        logger.warn({ err, interviewId: interview.id }, "AI interview summary skipped");
      }
    }

    const feedback = await db.$transaction(async (tx) => {
      const created = await tx.interviewFeedback.create({
        data: {
          organizationId: actor.organizationId,
          interviewId: interview.id,
          scorecardId: body.scorecardId || null,
          authorId: actor.userId,
          notes: body.notes,
          aiSummary,
          recommendation: body.recommendation || null,
          ratings: {
            create: body.ratings.map((r) => ({
              criterionKey: r.criterionKey,
              label: r.label,
              score: Math.min(r.score, r.maxScore),
              maxScore: r.maxScore,
              comment: r.comment || null,
            })),
          },
        },
        include: {
          author: { select: { id: true, name: true, email: true } },
          ratings: true,
        },
      });

      if (interview.status === "SCHEDULED" || interview.status === "RESCHEDULED") {
        await tx.interview.update({
          where: { id: interview.id },
          data: { status: "COMPLETED" },
        });
      }

      return created;
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "interview_feedback.submitted",
      targetType: "interview",
      targetId: interview.id,
      metadata: {
        feedbackId: feedback.id,
        ratingsCount: feedback.ratings.length,
        hasAiSummary: Boolean(aiSummary),
      },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ feedback }, 201, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
