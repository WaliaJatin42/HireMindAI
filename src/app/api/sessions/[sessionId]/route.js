import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getAuthContext } from "@/lib/auth-context";
import { db } from "@/lib/db";

export async function DELETE(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { sessionId } = await context.params;
    const actor = await getAuthContext(request.headers, {
      allowMissingOrg: true,
      allowMfaPending: true,
    });

    // Strictly scoped to actor.userId so a user cannot revoke or guess another user's session.
    const result = await db.session.deleteMany({
      where: {
        id: sessionId,
        userId: actor.userId,
      },
    });

    if (result.count === 0) {
      throw new AppError("NOT_FOUND", "Session not found.", 404);
    }

    return apiSuccess({ revoked: true, id: sessionId }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
