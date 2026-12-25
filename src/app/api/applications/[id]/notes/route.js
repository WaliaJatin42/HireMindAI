import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { createApplicationNoteSchema } from "@/features/candidates/schemas/candidate-schemas";

export async function POST(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_READ_ALL,
      request.headers,
    );
    const body = createApplicationNoteSchema.parse(await request.json());

    const existing = await tenantDb.applications.findById(id);
    if (!existing) {
      throw new AppError("NOT_FOUND", "Application not found.", 404);
    }

    const note = await db.applicationNote.create({
      data: {
        organizationId: actor.organizationId,
        applicationId: existing.id,
        authorId: actor.userId,
        body: body.body,
        isInternal: body.isInternal,
      },
      include: {
        author: { select: { id: true, name: true, email: true } },
      },
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "application.note_added",
      targetType: "candidate",
      targetId: existing.candidateId,
      metadata: { applicationId: existing.id, noteId: note.id },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ note }, 201, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
