import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { runStructuredAiPrompt } from "@/lib/ai/service";
import {
  sanitizeUntrustedResumeText,
  stripProtectedTraits,
  wrapUntrustedResumeBlock,
} from "@/lib/ai/safety";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { extractTextFromResumeRecord } from "@/lib/resume-text";
import {
  resumeExtractionOutputSchema,
  resumeExtractRequestSchema,
} from "@/features/screening/schemas/screening-schemas";

/**
 * Module E: Structured resume extraction with AiTask state tracking:
 * UPLOADED -> QUEUED -> PROCESSING -> EXTRACTED -> COMPLETED (or FAILED with retries).
 */
export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_MANAGE,
      request.headers,
    );
    const body = resumeExtractRequestSchema.parse(await request.json());

    const resume = await db.resume.findFirst({
      where: { id: body.resumeId, organizationId: actor.organizationId },
      include: {
        candidate: { select: { id: true, fullName: true } },
      },
    });
    if (!resume) {
      throw new AppError("NOT_FOUND", "Resume not found.", 404);
    }

    let rawText = body.rawTextOverride ?? resume.extractedText ?? "";
    if (rawText.trim().length < 20) {
      try {
        rawText = await extractTextFromResumeRecord(resume);
      } catch {
        rawText = "";
      }
    }
    if (rawText.trim().length < 20) {
      throw new AppError(
        "NO_EXTRACTABLE_TEXT",
        "No readable text could be extracted from this resume file (scanned PDFs require OCR or pasted text).",
        422,
      );
    }

    const { sanitizedText, warnings: safetyWarnings } = sanitizeUntrustedResumeText(rawText);

    // Track task lifecycle across retries
    let task = await db.aiTask.findFirst({
      where: {
        organizationId: actor.organizationId,
        resumeId: resume.id,
        type: "resume_extract",
      },
      orderBy: { createdAt: "desc" },
    });

    if (task && task.status === "FAILED" && task.attempts >= task.maxAttempts && !body.reprocess) {
      throw new AppError(
        "MAX_RETRIES_EXCEEDED",
        "Automatic retry limit reached. Trigger manual reprocessing to retry.",
        409,
      );
    }

    task = task
      ? await db.aiTask.update({
          where: { id: task.id },
          data: {
            status: "PROCESSING",
            attempts: task.attempts + 1,
            startedAt: new Date(),
            errorMessage: null,
          },
        })
      : await db.aiTask.create({
          data: {
            organizationId: actor.organizationId,
            type: "resume_extract",
            status: "PROCESSING",
            resumeId: resume.id,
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
        promptKey: "resume-extract",
        variables: {
          resumeBlock: wrapUntrustedResumeBlock(sanitizedText),
        },
        outputSchema: resumeExtractionOutputSchema,
      });

      const cleanedData = stripProtectedTraits(aiResult.data);
      const mergedWarnings = [...safetyWarnings, ...(cleanedData.warnings ?? [])];

      const extraction = await db.resumeExtraction.create({
        data: {
          organizationId: actor.organizationId,
          candidateId: resume.candidateId,
          resumeId: resume.id,
          status: "EXTRACTED",
          rawText: sanitizedText,
          usedOcr: Boolean(body.rawTextOverride),
          structuredData: cleanedData,
          warnings: mergedWarnings,
          promptVersionId: aiResult.meta.promptVersionId,
        },
      });

      await db.resume.update({
        where: { id: resume.id },
        data: { extractedText: sanitizedText },
      });
      await db.candidateProfile.updateMany({
        where: { organizationId: actor.organizationId, candidateId: resume.candidateId },
        data: { extractedText: sanitizedText },
      });

      await db.aiTask.update({
        where: { id: task.id },
        data: { status: "COMPLETED", completedAt: new Date() },
      });

      const { ipAddress, userAgent } = getRequestMetadata(request.headers);
      await tenantDb.auditLogs.record({
        action: "ai.resume_extracted",
        targetType: "candidate",
        targetId: resume.candidateId,
        metadata: {
          taskId: task.id,
          extractionId: extraction.id,
          warningCount: mergedWarnings.length,
        },
        ipAddress,
        userAgent,
      });

      return apiSuccess(
        {
          task: { ...task, status: "COMPLETED" },
          extraction,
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
          errorMessage: (err?.message || "Extraction failed").slice(0, 500),
        },
      });
      throw err;
    }
  } catch (error) {
    return apiError(error, requestId);
  }
}
