import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import { mergeCandidatesTransaction } from "@/lib/candidates";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { mergeCandidateSchema } from "@/features/candidates/schemas/candidate-schemas";

export async function POST(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor } = await requirePermission(PERMISSIONS.CANDIDATES_MANAGE, request.headers);
    const body = mergeCandidateSchema.parse(await request.json());

    const merged = await mergeCandidatesTransaction(db, {
      organizationId: actor.organizationId,
      primaryId: id,
      duplicateId: body.duplicateId,
      actorUserId: actor.userId,
    });

    return apiSuccess({ candidate: merged }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
