import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import { PERMISSIONS } from "@/lib/permissions";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { tenantDb } = await requirePermission(PERMISSIONS.MEMBERS_READ, request.headers);
    const members = await tenantDb.memberships.list();
    return apiSuccess({ members }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
