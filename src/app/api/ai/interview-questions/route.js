import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { runStructuredAiPrompt } from "@/lib/ai/service";
import { PERMISSIONS } from "@/lib/permissions";
import {
  aiInterviewQuestionsOutputSchema,
  generateInterviewQuestionsSchema,
} from "@/features/interviews/schemas/interview-schemas";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.JOBS_READ, request.headers);
    const url = new URL(request.url);
    const jobId = url.searchParams.get("jobId");
    if (!jobId) {
      throw new AppError("VALIDATION_ERROR", "jobId query parameter is required.", 400);
    }

    const job = await db.job.findFirst({
      where: { id: jobId, organizationId: actor.organizationId },
      select: { id: true, title: true },
    });
    if (!job) {
      throw new AppError("NOT_FOUND", "Job not found.", 404);
    }

    const [questions, scorecards] = await Promise.all([
      db.interviewQuestion.findMany({
        where: { organizationId: actor.organizationId, jobId },
        orderBy: [{ topic: "asc" }, { createdAt: "desc" }],
      }),
      db.interviewScorecard.findMany({
        where: { organizationId: actor.organizationId, jobId },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return apiSuccess({ job, questions, scorecards }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(PERMISSIONS.JOBS_MANAGE, request.headers);
    const body = generateInterviewQuestionsSchema.parse(await request.json());

    const job = await db.job.findFirst({
      where: { id: body.jobId, organizationId: actor.organizationId },
      include: {
        requirements: { include: { skill: { select: { name: true } } } },
      },
    });
    if (!job) {
      throw new AppError("NOT_FOUND", "Job not found.", 404);
    }

    let candidateContext = "General candidate evaluation for this role.";
    if (body.candidateId) {
      const candidate = await db.candidate.findFirst({
        where: { id: body.candidateId, organizationId: actor.organizationId },
        select: {
          fullName: true,
          totalExperienceYears: true,
          skills: { select: { skill: { select: { name: true } } } },
        },
      });
      if (!candidate) {
        throw new AppError("NOT_FOUND", "Candidate not found.", 404);
      }
      candidateContext = `Candidate: ${candidate.fullName}, experience: ${
        candidate.totalExperienceYears ?? "unspecified"
      } years, skills: ${candidate.skills.map((s) => s.skill.name).join(", ") || "not listed"}.`;
    }

    const skillsList = [
      ...job.requirements.map((r) => `${r.skill.name} (${r.type})`),
      ...body.focusTopics,
    ].join(", ");

    const aiResult = await runStructuredAiPrompt({
      prismaClient: db,
      organizationId: actor.organizationId,
      userId: actor.userId,
      promptKey: "interview-questions",
      variables: {
        jobTitle: job.title,
        skillsList: skillsList || job.title,
        candidateContext,
      },
      outputSchema: aiInterviewQuestionsOutputSchema,
      temperature: 0.4,
    });

    const saved = await db.$transaction(async (tx) => {
      const createdQuestions = [];
      for (const q of aiResult.data.questions) {
        const record = await tx.interviewQuestion.create({
          data: {
            organizationId: actor.organizationId,
            jobId: job.id,
            topic: q.topic,
            category: q.category,
            question: q.question,
            expectedSignal: q.expectedSignal || null,
            isAiGenerated: true,
          },
        });
        createdQuestions.push(record);
      }

      let scorecard = null;
      if (body.saveScorecard && aiResult.data.scorecardCriteria.length > 0) {
        scorecard = await tx.interviewScorecard.create({
          data: {
            organizationId: actor.organizationId,
            jobId: job.id,
            title: `${job.title} — Structured Scorecard`,
            criteria: aiResult.data.scorecardCriteria,
          },
        });
      }

      return { createdQuestions, scorecard };
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "interview_questions.generated",
      targetType: "job",
      targetId: job.id,
      metadata: {
        count: saved.createdQuestions.length,
        scorecardCreated: Boolean(saved.scorecard),
        promptVersion: aiResult.meta.promptVersion,
      },
      ipAddress,
      userAgent,
    });

    return apiSuccess(
      {
        questions: saved.createdQuestions,
        scorecard: saved.scorecard,
        meta: aiResult.meta,
      },
      201,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
