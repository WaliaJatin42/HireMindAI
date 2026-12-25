import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { runStructuredAiPrompt } from "@/lib/ai/service";
import {
  enforceEvidenceGrounding,
  sanitizeUntrustedResumeText,
  wrapUntrustedResumeBlock,
} from "@/lib/ai/safety";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { extractTextFromResumeRecord } from "@/lib/resume-text";
import {
  matchAnalysisOutputSchema,
  matchAnalysisRequestSchema,
} from "@/features/screening/schemas/screening-schemas";

/**
 * Module E: Evidence-backed job requirement comparison.
 * Advisory only — never rejects or hires candidates automatically.
 * Every "FOUND" item is verified verbatim against the source resume text.
 */
export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_MANAGE,
      request.headers,
    );
    const body = matchAnalysisRequestSchema.parse(await request.json());

    const [candidate, job] = await Promise.all([
      tenantDb.candidates.findById(body.candidateId),
      tenantDb.jobs.findById(body.jobId),
    ]);
    if (!candidate) {
      throw new AppError("NOT_FOUND", "Candidate not found.", 404);
    }
    if (!job) {
      throw new AppError("NOT_FOUND", "Job not found.", 404);
    }

    const latestExtraction = await db.resumeExtraction.findFirst({
      where: {
        organizationId: actor.organizationId,
        candidateId: candidate.id,
        ...(body.resumeId ? { resumeId: body.resumeId } : {}),
      },
      orderBy: { createdAt: "desc" },
    });

    let sourceText =
      latestExtraction?.rawText ??
      candidate.profile?.extractedText ??
      candidate.resumes?.find((r) => r.extractedText)?.extractedText ??
      "";

    // Automatically extract text directly from the uploaded PDF/DOCX/TXT resume if not extracted yet.
    if (sourceText.trim().length < 20) {
      const targetResume =
        (body.resumeId
          ? candidate.resumes?.find((r) => r.id === body.resumeId)
          : candidate.resumes?.[0]) ?? null;
      if (targetResume) {
        try {
          const parsedText = await extractTextFromResumeRecord(targetResume);
          if (parsedText.trim().length >= 20) {
            sourceText = parsedText;
            await Promise.all([
              db.resume.update({
                where: { id: targetResume.id },
                data: { extractedText: parsedText },
              }),
              db.candidateProfile.updateMany({
                where: { organizationId: actor.organizationId, candidateId: candidate.id },
                data: { extractedText: parsedText },
              }),
            ]);
          }
        } catch {
          // Leave sourceText empty so the clean 422 message is returned below.
        }
      }
    }

    if (sourceText.trim().length < 20) {
      throw new AppError(
        "NO_EXTRACTED_RESUME",
        "Could not read text from this resume file. Upload a text-based PDF/DOCX/TXT or paste resume text in Resume Extraction first.",
        422,
      );
    }

    const requirementsList = (job.requirements ?? [])
      .map((req) => `- [${req.type}] ${req.skill.name}`)
      .join("\n");
    if (!requirementsList) {
      throw new AppError(
        "NO_JOB_REQUIREMENTS",
        "Add required or preferred skills to the job before running match analysis.",
        422,
      );
    }

    const { sanitizedText, warnings: safetyWarnings } = sanitizeUntrustedResumeText(sourceText);

    const task = await db.aiTask.create({
      data: {
        organizationId: actor.organizationId,
        type: "match_analysis",
        status: "PROCESSING",
        jobId: job.id,
        resumeId: latestExtraction?.resumeId ?? candidate.resumes?.[0]?.id ?? null,
        attempts: 1,
        queuedAt: new Date(),
        startedAt: new Date(),
      },
    });

    try {
      const aiResult = await runStructuredAiPrompt({
        prismaClient: db,
        organizationId: actor.organizationId,
        userId: actor.userId,
        promptKey: "match-analysis",
        variables: {
          jobTitle: job.title,
          requirementsList,
          resumeBlock: wrapUntrustedResumeBlock(sanitizedText),
        },
        outputSchema: matchAnalysisOutputSchema,
      });

      // Downgrade any "FOUND" claim whose quote is not literally present in the resume text.
      const groundedItems = enforceEvidenceGrounding(sanitizedText, aiResult.data.requirementItems);

      const analysis = await db.candidateMatchAnalysis.create({
        data: {
          organizationId: actor.organizationId,
          candidateId: candidate.id,
          jobId: job.id,
          status: "ANALYSED",
          summary: aiResult.data.summary,
          requirementItems: groundedItems,
          verifyQuestions: aiResult.data.verifyQuestions,
          promptVersionId: aiResult.meta.promptVersionId,
        },
      });

      await db.aiTask.update({
        where: { id: task.id },
        data: { status: "COMPLETED", completedAt: new Date() },
      });

      const { ipAddress, userAgent } = getRequestMetadata(request.headers);
      await tenantDb.auditLogs.record({
        action: "ai.match_analysed",
        targetType: "candidate",
        targetId: candidate.id,
        metadata: {
          taskId: task.id,
          analysisId: analysis.id,
          jobId: job.id,
          downgradedCount: groundedItems.filter((i) => i.verificationWarning).length,
        },
        ipAddress,
        userAgent,
      });

      return apiSuccess(
        {
          analysis,
          safetyWarnings,
          meta: aiResult.meta,
        },
        200,
        requestId,
      );
    } catch (err) {
      await db.aiTask.update({
        where: { id: task.id },
        data: {
          status: "FAILED",
          errorMessage: (err?.message || "Match analysis failed").slice(0, 500),
        },
      });
      throw err;
    }
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.CANDIDATES_READ_ALL, request.headers);
    const analyses = await db.candidateMatchAnalysis.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        candidate: { select: { id: true, fullName: true, email: true } },
        job: { select: { id: true, title: true } },
      },
    });
    const tasks = await db.aiTask.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { updatedAt: "desc" },
      take: 20,
    });
    return apiSuccess({ analyses, tasks }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
