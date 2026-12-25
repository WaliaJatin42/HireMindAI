import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { acceptInvitationTransaction } from "@/lib/invitations";

export async function POST(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { token } = await context.params;
    const actor = await getAuthContext(request.headers, {
      allowMissingOrg: true,
      allowMfaPending: true,
    });
    const { ipAddress, userAgent } = getRequestMetadata(request.headers);

    const result = await acceptInvitationTransaction({
      prismaClient: db,
      token,
      user: actor.user,
      sessionId: actor.sessionId,
      ipAddress,
      userAgent,
    });

    return apiSuccess(
      {
        organization: result.organization,
        role: result.membership.role,
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
