import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { runStructuredAiPrompt } from "@/lib/ai/service";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import {
  aiGeneratedJobSchema,
  generateJobPromptSchema,
} from "@/features/jobs/schemas/job-schemas";

/**
 * Generates an unreviewed AI job draft from a short prompt.
 * Never persists or publishes a job automatically — a recruiter must review,
 * edit, and explicitly confirm before publishing.
 */
export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.JOBS_MANAGE, request.headers);
    const body = generateJobPromptSchema.parse(await request.json());

    const contextLines = [];
    if (body.departmentName) contextLines.push(`Department: ${body.departmentName}`);
    if (body.location) contextLines.push(`Location: ${body.location}`);
    const contextBlock =
      contextLines.length > 0 ? `\n\nAdditional context:\n${contextLines.join("\n")}` : "";

    const result = await runStructuredAiPrompt({
      prismaClient: db,
      organizationId: actor.organizationId,
      userId: actor.userId,
      promptKey: "job-generator",
      variables: {
        prompt: body.prompt,
        contextBlock,
      },
      outputSchema: aiGeneratedJobSchema,
    });

    return apiSuccess(
      {
        draft: result.data,
        aiGenerated: true,
        requiresReviewBeforePublish: true,
        meta: result.meta,
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
