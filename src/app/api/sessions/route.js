import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { getAuthContext } from "@/lib/auth-context";
import { db } from "@/lib/db";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const actor = await getAuthContext(request.headers, {
      allowMissingOrg: true,
      allowMfaPending: true,
    });

    const sessions = await db.session.findMany({
      where: {
        userId: actor.userId,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        updatedAt: true,
        expiresAt: true,
        activeOrganizationId: true,
      },
      orderBy: { updatedAt: "desc" },
    });

    return apiSuccess(
      {
        sessions: sessions.map((s) => ({
          ...s,
          current: s.id === actor.sessionId,
        })),
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
